import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMultipart,inspectFile,scopeFor,MAX_BYTES,attachmentView,storeAttachedOrder,listFiles,readFile,deleteFiles,initializeIntake} from '../decreia-intake.mjs';
import {Pool} from 'pg';
import AdmZip from 'adm-zip';
import {randomBytes} from 'node:crypto';
import {inspectZip} from '../decreia-zip.mjs';
import express from 'express';
import {initializeDecreia,mountDecreia} from '../decreia.mjs';
import {digest} from '../security.mjs';
const boundary='test-boundary-9876';
function multipart(parts){
 const buffers=[];for(const p of parts){
  buffers.push(Buffer.from('--'+boundary+'\r\nContent-Disposition: form-data; name="'+p.name+'"'+(p.filename!=null?'; filename="'+p.filename+'"':'')+'\r\n'+(p.filename!=null?'Content-Type: application/octet-stream\r\n':'')+'\r\n'),Buffer.isBuffer(p.value)?p.value:Buffer.from(p.value),Buffer.from('\r\n'));
 }buffers.push(Buffer.from('--'+boundary+'--\r\n'));return Buffer.concat(buffers);
}
const headers={'content-type':'multipart/form-data; boundary='+boundary};
test('accepts multiple arbitrary formats, preserves bytes and detects formats',async()=>{
 const parts=[{name:'command',value:'Investiga'},{name:'attachments',filename:'a.pdf',value:'%PDF-1.7'},{name:'attachments',filename:'unknown.abc',value:Buffer.from([0,255,1])},{name:'attachments',filename:'c.csv',value:'x,y\n1,2'},{name:'attachments',filename:'script.py',value:'print("not executed")'}];
 const {fields,files}=await parseMultipart(multipart(parts),headers);
 assert.equal(fields.command,'Investiga');assert.equal(files.length,4);assert.deepEqual(files[1].data,parts[2].value);
 const m=files.map(inspectFile);assert.equal(m[0].kind,'PDF');assert.equal(m[1].analysis,'ADAPTADOR_PENDENTE');assert.equal(m[2].structure.lines,2);assert.match(m[3].kind,/não executado/);
 assert.equal(inspectFile({filename:'test.xlsx',data:Buffer.from('PK\x03\x04','binary')}).kind,'XLSX (contentor ZIP)');
 assert.equal(inspectFile({filename:'data.json',data:Buffer.from('[1,2]')}).structure.items,2);
});
test('rejects duplicate fields, unexpected fields, excess files and oversized payloads',async()=>{
 for(const parts of [[{name:'command',value:'x'},{name:'command',value:'y'}],[{name:'other',value:'x'}],Array.from({length:6},()=>({name:'attachments',filename:'x',value:'y'})),[{name:'attachments',filename:'x',value:Buffer.alloc(MAX_BYTES+1)}]]){
  await assert.rejects(parseMultipart(multipart(parts),headers));
 }
});
test('session scope and escaped previews',()=>{
 assert.equal(scopeFor({kind:'owner'}),'owner');assert.match(scopeFor({kind:'console',token:'a'.repeat(64)}),/^session:[a-f0-9]{64}$/);assert.throws(()=>scopeFor({kind:'console'}));
 const m=inspectFile({filename:'<script>.txt',data:Buffer.from('<script>alert(1)</script>')});
 const html=attachmentView({id:'job'},[{ordinal:1,metadata:m}],'<input name="_csrf" value="test">');assert(!html.includes('<script>'));assert.match(html,/&lt;script&gt;/);
});
test('real PostgreSQL attachment lifecycle and access isolation',{skip:!process.env.DECREIA_INTAKE_TEST_DATABASE_URL},async()=>{
 const pool=new Pool({connectionString:process.env.DECREIA_INTAKE_TEST_DATABASE_URL});
 const query=(q,p)=>pool.query(q,p);
 try{
  await initializeDecreia(query);
  const id='12345678-1234-4234-8123-123456789abc',scope='session:'+'a'.repeat(64),other='session:'+'b'.repeat(64);
  await query('DELETE FROM nm_decreia_jobs WHERE id=$1',[id]);
  const data=Buffer.from('abc,def\n1,2');
  const request={id,command:'test',scope,files:[{filename:'data.csv',data,declaredType:'text/csv'}]};
  assert.deepEqual(await storeAttachedOrder(pool,request),{created:true,allowed:true});
  assert.deepEqual(await storeAttachedOrder(pool,request),{created:false,allowed:true});
  assert.deepEqual(await storeAttachedOrder(pool,{...request,scope:other}),{created:false,allowed:false});
  assert.equal((await listFiles(query,id,scope)).length,1);assert.equal((await listFiles(query,id,other)).length,0);
  assert.deepEqual((await readFile(query,id,1,'owner')).payload,data);assert.equal(await readFile(query,id,1,other),undefined);
  await deleteFiles(query,id,other);assert.equal((await listFiles(query,id,scope)).length,1);
  await deleteFiles(query,id,'owner');assert.equal((await listFiles(query,id,scope)).length,0);
  await query('DELETE FROM nm_decreia_jobs WHERE id=$1',[id]);
 }finally{await pool.end();}
});

test('actual authenticated multipart route, CSRF, private receipt and download',{skip:!process.env.DECREIA_INTAKE_TEST_DATABASE_URL},async()=>{
 const pool=new Pool({connectionString:process.env.DECREIA_INTAKE_TEST_DATABASE_URL}),query=(q,p)=>pool.query(q,p);
 const id='12345678-1234-4234-8123-123456789abd',token='d'.repeat(64),other='e'.repeat(64);
 const auth={cookie:'__Host-nm_decreia='+token},foreign={cookie:'__Host-nm_decreia='+other};
 let server;
 try{
  await initializeDecreia(query);
  await query('DELETE FROM nm_decreia_jobs WHERE id=$1',[id]);
  for(const [t,csrf] of [[token,'intake-csrf'],[other,'other-csrf']])await query("INSERT INTO nm_decreia_sessions(id_digest,csrf,expires_at) VALUES($1,$2,now()+interval '1 hour') ON CONFLICT(id_digest) DO UPDATE SET csrf=EXCLUDED.csrf,expires_at=EXCLUDED.expires_at",[digest(t),csrf]);
  const app=express();app.use(express.urlencoded({extended:false}));
  app.use((req,res,next)=>{if(req.get('x-fixture-owner')==='yes')req.actor={stage:2,csrf:'owner-csrf'};next();});
  const wrap=f=>(req,res,next)=>Promise.resolve(f(req,res,next)).catch(next);
  mountDecreia(app,{query,pool,wrap,page:(t,b)=>b,requireAdmin:(q,s,n)=>s.sendStatus(403),requireCsrf:(q,s,n)=>s.sendStatus(403),csrf:()=>'',limit:(q,s,n)=>n(),audit:async()=>{}});
  server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const base='http://127.0.0.1:'+server.address().port;
  const get=(p,headers={})=>fetch(base+p,{headers,redirect:'manual'});
  const zip=new AdmZip();zip.addFile('README.md',Buffer.from('# Teste ZIP\nconteúdo privado'));zip.addFile('solver.py',Buffer.from('raise RuntimeError("never executed")'));const data=zip.toBuffer();
  const upload=(headers,csrf)=>{const f=new FormData();f.append('id',id);f.append('mode','auto');f.append('command','investigação privada fixture');f.append('_csrf',csrf);f.append('attachments',new Blob([data]),'projeto.zip');return fetch(base+'/decreia/pedidos',{method:'POST',headers,body:f,redirect:'manual'});};
  assert.equal((await upload({},'intake-csrf')).status,303);
  assert.equal((await upload(auth,'wrong')).status,403);
  const added=await upload(auth,'intake-csrf');assert.equal(added.status,303);assert.equal(added.headers.get('location'),'/decreia/pedidos/'+id);
  const job=(await query('SELECT status,attachment_scope FROM nm_decreia_jobs WHERE id=$1',[id])).rows[0];assert.equal(job.status,'ATTACHMENTS_STORED');assert.equal(job.attachment_scope,scopeFor({kind:'console',token}));
  const receipt=await get('/decreia/pedidos/'+id,auth);assert.equal(receipt.status,200);const html=await receipt.text();assert.match(html,/projeto\.zip/);assert.match(html,/README\.md/);assert.match(html,/Conteúdo ZIP/);assert.match(html,/conteúdo privado/);
  assert.equal((await get('/decreia/pedidos/'+id,foreign)).status,404);
  assert.equal((await get('/decreia/pedidos/'+id+'/estado',foreign)).status,404);
  assert.equal((await get('/decreia/pedidos/'+id+'/anexos/1',foreign)).status,404);
  const download=await get('/decreia/pedidos/'+id+'/anexos/1',auth);assert.equal(download.status,200);assert.match(download.headers.get('content-disposition'),/attachment/);assert.deepEqual(Buffer.from(await download.arrayBuffer()),data);
  assert.equal((await get('/decreia/pedidos/'+id+'/anexos/1',{'x-fixture-owner':'yes'})).status,200);
  assert.equal((await get('/decreia',foreign)).status,200);
 }finally{
  if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}
  await query('DELETE FROM nm_decreia_jobs WHERE id=$1',[id]);await query('DELETE FROM nm_decreia_sessions WHERE id_digest=ANY($1::text[])',[[digest(token),digest(other)]]);
  await pool.end();
 }
});

test('valid ZIP, bounded text previews, no extraction and hostile directory metadata',()=>{
 const z=new AdmZip();z.addFile('README.md',Buffer.from('private test'));z.addFile('src/main.py',Buffer.from('print("not executed")'));const bytes=z.toBuffer();
 const r=inspectZip(bytes);assert.equal(r.status,'INDEXED');assert.equal(r.entryCount,2);assert.equal(r.samples.length,2);
 assert.equal(inspectFile({filename:'test.zip',data:bytes}).analysis,'ZIP_INDEXADO');
 assert.equal(inspectZip(bytes.subarray(0,bytes.length-5)).status,'REVIEW_REQUIRED');
 const corrupt=Buffer.from(bytes);const pos=corrupt.indexOf(Buffer.from('README.md'),corrupt.indexOf(Buffer.from('PK\x01\x02','binary')));assert(pos>0);Buffer.from('../BAD.md').copy(corrupt,pos);const a=inspectZip(corrupt);assert.equal(a.status,'REVIEW_REQUIRED');assert.equal(a.unsafeEntries,1);assert(!a.samples.some(x=>x.name.includes('..')));
});
test('real ZIP larger than previous 25 MiB threshold is accepted',async()=>{
 const z=new AdmZip();z.addFile('data.bin',randomBytes(26*1024*1024));const b=z.toBuffer();assert(b.length>25*1024*1024);assert(b.length<MAX_BYTES);
 const {files}=await parseMultipart(multipart([{name:'attachments',filename:'large.zip',value:b}]),headers);assert.deepEqual(files[0].data,b);assert.equal(inspectFile(files[0]).archive.entryCount,1);
});

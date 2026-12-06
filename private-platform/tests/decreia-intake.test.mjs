import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMultipart,inspectFile,scopeFor,MAX_BYTES,attachmentView,storeAttachedOrder,listFiles,readFile,deleteFiles,initializeIntake} from '../decreia-intake.mjs';
import {Pool} from 'pg';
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
  await query("CREATE TABLE IF NOT EXISTS nm_decreia_jobs(id uuid PRIMARY KEY,mode text NOT NULL,command text NOT NULL,request_sha256 text NOT NULL,status text NOT NULL,detail text)");
  await initializeIntake(query);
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

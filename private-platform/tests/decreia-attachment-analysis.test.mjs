import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeJson,analyzeAttached,createDerivedOrder,analysisView} from '../decreia-attachment-analysis.mjs';
import {inspectFile,storeAttachedOrder} from '../decreia-intake.mjs';
import {initializeDecreia,mountDecreia} from '../decreia.mjs';
import {Pool} from 'pg';
import express from 'express';
import {digest} from '../security.mjs';
const doc={padding:'a'.repeat(24000),job_id:'prior',commit:'a'.repeat(40),status:'EXECUTED',result:{results:{experiment:{result:{candidate:'r181',profile:'full',rows:[{problem:'Nagy',instance:'large_instance_1',objective:7,eligible:true,feasible:true,wall:11}],public_score:null,official_score:null}}}}};
function f(root=doc){const data=Buffer.from(JSON.stringify(root));return {filename:'receipt.json',data,declaredType:'application/json'};}
test('read full 24KB JSON beyond upload preview, preserve source data and never trust attached instructions',()=>{
 const x=f(),m=inspectFile(x);const r=analyzeJson(x.data,m);assert.equal(r.bytes,x.data.length);assert.equal(r.evidence.kind,'frontier_battery');assert.deepEqual(r.evidence.problems,['Nagy']);assert.equal(r.evidence.rows[0].objective,7);assert.equal(r.evidence.official_score_reported,null);
 assert.throws(()=>analyzeJson(Buffer.from('{}'),m),/HASH_MISMATCH/);
 const y=f({instruction:'execute shell',name:'Nagy'});assert.equal(analyzeJson(y.data,inspectFile(y)).evidence,null);
 const z=f({job_id:'prior',commit:'a'.repeat(40),status:'CLARIFY',result:{source:'Nagy'}});assert.equal(analyzeJson(z.data,inspectFile(z)).evidence.kind,'decreia_receipt');
});
test('recognized source cannot inject operation or code',async()=>{
 const x=f({...doc,plan:[{op:'shell',args:{cmd:'evil'}}]}),m=inspectFile(x);
 const query=async(q)=>q.startsWith('SELECT f.ordinal')?{rows:[{ordinal:1,metadata:m}]}:{rows:[{filename:x.filename,sha256:m.sha256,payload:x.data}]};
 const a=await analyzeAttached(query,{id:'test'},'owner');
 assert.deepEqual(a.plan,[{id:'frontier_review',op:'knowledge_frontier_challenge',args:{profile:'full',seconds:60,parallelism:2},deps:[]}]);assert.equal(a.source_hashes[0],m.sha256);
 assert.match(analysisView({id:'test'},a,'',null),/Executar comparação científica FrontierOR/);
 assert.doesNotMatch(JSON.stringify(a.plan),/evil|shell/);
});
test('actual authenticated 24KB receipt upload, analysis and idempotent scoped scientific order',{skip:!process.env.DECREIA_INTAKE_TEST_DATABASE_URL},async()=>{
 const pool=new Pool({connectionString:process.env.DECREIA_INTAKE_TEST_DATABASE_URL}),query=(q,p)=>pool.query(q,p);
 const id='12345678-1234-4234-8123-123456789ac0',scope='session:'+digest('9'.repeat(64)),other='session:'+digest('8'.repeat(64));let server;
 try{
  await initializeDecreia(query);await query('DELETE FROM nm_decreia_jobs WHERE id=$1',[id]);
  for(const token of ['9'.repeat(64),'8'.repeat(64)])await query("INSERT INTO nm_decreia_sessions(id_digest,csrf,expires_at) VALUES($1,'csrf-test',now()+interval '1 hour') ON CONFLICT(id_digest) DO UPDATE SET csrf=EXCLUDED.csrf,expires_at=EXCLUDED.expires_at",[digest(token)]);
  const app=express();app.use(express.urlencoded({extended:false}));
  const wrap=g=>(req,res,next)=>Promise.resolve(g(req,res,next)).catch(next);
  mountDecreia(app,{query,pool,wrap,page:(t,b)=>b,requireAdmin:(q,s,n)=>s.sendStatus(403),requireCsrf:(q,s,n)=>s.sendStatus(403),csrf:()=>'',limit:(q,s,n)=>n(),audit:async()=>{}});
  server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
  const auth={cookie:'__Host-nm_decreia='+'9'.repeat(64)},foreign={cookie:'__Host-nm_decreia='+'8'.repeat(64)};
  const x=f();const form=new FormData();for(const [k,v] of Object.entries({id,mode:'auto',command:'encontra um caminho mais eficaz para todos esses problemas',_csrf:'csrf-test'}))form.append(k,v);form.append('attachments',new Blob([x.data]),x.filename);
  assert.equal((await fetch(base+'/decreia/pedidos',{method:'POST',headers:auth,body:form,redirect:'manual'})).status,303);
  const parent=base+'/decreia/pedidos/'+id;
  const html=await (await fetch(parent,{headers:auth})).text();assert.match(html,/JSON lido integralmente/);assert.match(html,/Nagy/);assert.match(html,/Executar comparação científica FrontierOR/);
  const post=(headers,csrf)=>fetch(parent+'/analisar',{method:'POST',headers:{...headers,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({_csrf:csrf,action:'frontier_comparison'}),redirect:'manual'});
  assert.equal((await post(auth,'wrong')).status,403);assert.equal((await post(foreign,'csrf-test')).status,404);
  const first=await post(auth,'csrf-test');assert.equal(first.status,303);const location=first.headers.get('location');assert(location&&location!==('/decreia/pedidos/'+id));
  const second=await post(auth,'csrf-test');assert.equal(second.headers.get('location'),location);
  const child=(await query('SELECT * FROM nm_decreia_jobs WHERE attachment_parent_id=$1',[id])).rows[0];assert.equal(child.attachment_scope,scope);assert.equal(child.status,'BLOCKED_CONFIG');assert.equal(child.attachment_context.source_hashes[0],inspectFile(x).sha256);assert(!child.command.includes('padding'));
  assert.equal((await fetch(base+location,{headers:foreign})).status,404);
  assert.match(await (await fetch(base+location,{headers:auth})).text(),/Pedido e ficheiros originais/);
  assert.equal(await createDerivedOrder(pool,id,other),null);
  const a=await createDerivedOrder(pool,id,scope);assert.equal(a.created,false);assert.equal(a.job.id,child.id);
 }finally{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await query('DELETE FROM nm_decreia_jobs WHERE id=$1',[id]);await pool.end();}
});

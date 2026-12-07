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

test('historical inventory is read completely, not treated as an executable instruction',()=>{
 const x=f({padding:'a'.repeat(26000),job_id:'prior',commit:'a'.repeat(40),status:'INVENTORY',result:{routes:[{id:'one',target:'TITAN'},{id:'two',target:'TITAN'},{id:'three',target:'AEGIS'}]}});
 const r=analyzeJson(x.data,inspectFile(x));
 assert.equal(r.evidence.kind,'decreia_inventory');assert.equal(r.evidence.inventory.routes,3);
 assert.deepEqual(r.evidence.inventory.engines,[{name:'TITAN',count:2},{name:'AEGIS',count:1}]);
});
test('inventory command overrides unrelated Frontier attachment plan',async()=>{
 const x=f(),m=inspectFile(x);
 const query=async(q)=>q.startsWith('SELECT f.ordinal')?{rows:[{ordinal:1,metadata:m}]}:{rows:[{filename:x.filename,sha256:m.sha256,payload:x.data}]};
 const a=await analyzeAttached(query,{id:'test',command:'Inventário'},'owner');
 assert.equal(a.inventory,true);assert.equal(a.plan,null);
 const html=analysisView({id:'test'},a,'',null);assert.match(html,/Consultar inventário atual do DECREIA/);assert.doesNotMatch(html,/Executar comparação científica FrontierOR/);
});
test('inventory with 26KB attachment dispatches independent scoped order and recovers existing pending order',{skip:!process.env.DECREIA_INTAKE_TEST_DATABASE_URL},async()=>{
 const pool=new Pool({connectionString:process.env.DECREIA_INTAKE_TEST_DATABASE_URL}),query=(q,p)=>pool.query(q,p);
 const id='12345678-1234-4234-8123-123456789ac1',old='12345678-1234-4234-8123-123456789ac2',scope='session:'+digest('9'.repeat(64)),other='session:'+digest('8'.repeat(64));let server;
 try{
  await initializeDecreia(query);await query('DELETE FROM nm_decreia_jobs WHERE id=ANY($1::uuid[])',[[id,old]]);
  for(const token of ['9'.repeat(64),'8'.repeat(64)])await query("INSERT INTO nm_decreia_sessions(id_digest,csrf,expires_at) VALUES($1,'csrf-test',now()+interval '1 hour') ON CONFLICT(id_digest) DO UPDATE SET csrf=EXCLUDED.csrf,expires_at=EXCLUDED.expires_at",[digest(token)]);
  const app=express();app.use(express.urlencoded({extended:false}));
  const wrap=g=>(req,res,next)=>Promise.resolve(g(req,res,next)).catch(next);
  mountDecreia(app,{query,pool,wrap,page:(t,b)=>b,requireAdmin:(q,s,n)=>s.sendStatus(403),requireCsrf:(q,s,n)=>s.sendStatus(403),csrf:()=>'',limit:(q,s,n)=>n(),audit:async()=>{}});
  server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
  const auth={cookie:'__Host-nm_decreia='+'9'.repeat(64)},foreign={cookie:'__Host-nm_decreia='+'8'.repeat(64)};
  const x=f({padding:'a'.repeat(26500),job_id:'prior',commit:'a'.repeat(40),status:'INVENTORY',result:{routes:[{id:'one',target:'TITAN'}]}});
  const form=new FormData();for(const [k,v] of Object.entries({id,mode:'auto',command:'Inventário',_csrf:'csrf-test'}))form.append(k,v);form.append('attachments',new Blob([x.data]),x.filename);
  assert.equal((await fetch(base+'/decreia/pedidos',{method:'POST',headers:auth,body:form,redirect:'manual'})).status,303);
  const child=(await query('SELECT * FROM nm_decreia_jobs WHERE attachment_parent_id=$1',[id])).rows[0];
  assert.equal(child.mode,'inventory');assert.equal(child.command,'');assert.equal(child.status,'BLOCKED_CONFIG');assert.equal(child.attachment_scope,scope);
  assert.equal(child.attachment_context.source_hashes[0],inspectFile(x).sha256);
  const html=await (await fetch(base+'/decreia/pedidos/'+id,{headers:auth})).text();assert.match(html,/Inventário — consulta e anexos/);assert.match(html,/Operações declaradas no inventário anexado: 1/);assert.match(html,/Consultar execução científica associada/);
  assert.equal((await fetch(base+'/decreia/pedidos/'+child.id,{headers:foreign})).status,404);
  assert.equal((await createDerivedOrder(pool,id,scope,'inventory')).created,false);
  assert.equal(await createDerivedOrder(pool,id,other,'inventory'),null);
  // A legacy ATTACHMENTS_STORED parent with an unsupported file still works.
  await storeAttachedOrder(pool,{id:old,command:'Inventário',scope,files:[{filename:'data.bin',data:Buffer.from([0,255,0,254]),declaredType:'application/octet-stream'}]});
  const post=(headers,action)=>fetch(base+'/decreia/pedidos/'+old+'/analisar',{method:'POST',headers:{...headers,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({_csrf:'csrf-test',action}),redirect:'manual'});
  assert.equal((await post(foreign,'inventory')).status,404);
  assert.equal((await post(auth,'frontier_comparison')).status,422);
  assert.equal((await post(auth,'inventory')).status,303);
  const legacy=(await query('SELECT * FROM nm_decreia_jobs WHERE attachment_parent_id=$1',[old])).rows[0];assert.equal(legacy.mode,'inventory');assert.equal(legacy.status,'BLOCKED_CONFIG');
 }finally{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await query('DELETE FROM nm_decreia_jobs WHERE id=ANY($1::uuid[])',[[id,old]]);await pool.end();}
});

test('six-member JSON receives structural inventory without assuming scientific validity',()=>{
 const x=f(Array.from({length:6},(_,i)=>({instance:i,certificate:{values:[1,2]},'<script>':'text'})));
 const r=analyzeJson(x.data,inspectFile(x));assert.equal(r.evidence,null);assert.equal(r.array_inventory.items,6);
 assert.equal(r.array_inventory.members[5].fields[1].type,'object');
 const html=analysisView({id:'test'},{reports:[r],inventory_available:true,scope:'local'},'',null);
 assert.match(html,/6 elementos na lista JSON/);assert.match(html,/Consultar inventário atual/);assert.doesNotMatch(html,/<script>/);
});
test('empty instruction with unrecognized array can explicitly request current inventory',{skip:!process.env.DECREIA_INTAKE_TEST_DATABASE_URL},async()=>{
 const pool=new Pool({connectionString:process.env.DECREIA_INTAKE_TEST_DATABASE_URL}),query=(q,p)=>pool.query(q,p);
 const id='12345678-1234-4234-8123-123456789ac3',scope='session:'+digest('9'.repeat(64));let server;
 try{
  await initializeDecreia(query);await query('DELETE FROM nm_decreia_jobs WHERE id=$1',[id]);
  await query("INSERT INTO nm_decreia_sessions(id_digest,csrf,expires_at) VALUES($1,'csrf-test',now()+interval '1 hour') ON CONFLICT(id_digest) DO UPDATE SET csrf=EXCLUDED.csrf,expires_at=EXCLUDED.expires_at",[digest('9'.repeat(64))]);
  const app=express();app.use(express.urlencoded({extended:false}));
  const wrap=g=>(req,res,next)=>Promise.resolve(g(req,res,next)).catch(next);
  mountDecreia(app,{query,pool,wrap,page:(t,b)=>b,requireAdmin:(q,s,n)=>s.sendStatus(403),requireCsrf:(q,s,n)=>s.sendStatus(403),csrf:()=>'',limit:(q,s,n)=>n(),audit:async()=>{}});
  server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
  const auth={cookie:'__Host-nm_decreia='+'9'.repeat(64)};
  await storeAttachedOrder(pool,{id,command:'',scope,files:[f(Array.from({length:6},(_,i)=>({item:i,data:Array(400).fill(1234)})))]});
  const parent=base+'/decreia/pedidos/'+id;
  const html=await (await fetch(parent,{headers:auth})).text();assert.match(html,/Sem instrução textual/);assert.match(html,/6 elementos na lista JSON/);assert.match(html,/Consultar inventário atual/);
  assert.equal((await query('SELECT id FROM nm_decreia_jobs WHERE attachment_parent_id=$1',[id])).rowCount,0);
  const post=()=>fetch(parent+'/analisar',{method:'POST',headers:{...auth,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({_csrf:'csrf-test',action:'inventory'}),redirect:'manual'});
  const a=await post();assert.equal(a.status,303);const b=await post();assert.equal(b.headers.get('location'),a.headers.get('location'));
  const child=(await query('SELECT * FROM nm_decreia_jobs WHERE attachment_parent_id=$1',[id])).rows[0];assert.equal(child.mode,'inventory');assert.equal(child.command,'');assert.equal(child.attachment_scope,scope);
 }finally{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await query('DELETE FROM nm_decreia_jobs WHERE id=$1',[id]);await pool.end();}
});

import {admitUploadedPlan} from '../decreia-plan-admission.mjs';
function numericPlan(){
 const model={schema:'mathir.binary-rational.v1',variables:['x0','x1'],rows:[[[['x0','1'],['x1','1']], '<=', '1']],cost:[['x0','-1'],['x1','-2']],offset:'2'};
 return [{id:'inventory',op:'knowledge_frontier_inventory',args:{},deps:[]},{id:'solve',op:'knowledge_r175_optimize',args:{model,seconds:10},deps:['inventory']},...['00','01','10','11'].map(i=>({id:'prove_no_better_'+i,op:'knowledge_r174_optimize',args:{model,seconds:10,query:'count_and_optimum'},deps:['inventory']}))];
}
test('six-task numerical plan admitted, unknown operations, dependencies, references and excessive budgets rejected',()=>{
 const p=numericPlan(),a=admitUploadedPlan(p);assert.equal(a.tasks.length,6);assert.equal(a.seconds,50);
 const x=f(p),r=analyzeJson(x.data,inspectFile(x));assert.equal(r.status,'SCIENTIFIC_PLAN_ADMITTED');
 assert.match(analysisView({id:'test'},{reports:[r],uploaded_plan:r,scope:'local'},'',null),/Executar plano científico anexado/);
 for(const mutate of [p=>p[1].op='shell',p=>p[1].deps=['missing'],p=>p[1].args.model.rows[0][0][0][0]='not_in_model',p=>p[1].args.model.cost[0][1]={'$task':'inventory'},p=>p[1].args.seconds=100,p=>p[1].args.path='/tmp']){
   const q=structuredClone(p);mutate(q);assert.equal(admitUploadedPlan(q),null);
 }
});
test('uploaded numerical plan produces exact scoped order and can coexist with inventory',{skip:!process.env.DECREIA_INTAKE_TEST_DATABASE_URL},async()=>{
 const pool=new Pool({connectionString:process.env.DECREIA_INTAKE_TEST_DATABASE_URL}),query=(q,p)=>pool.query(q,p);
 const id='12345678-1234-4234-8123-123456789ac4',scope='session:'+digest('9'.repeat(64)),other='session:'+digest('8'.repeat(64));let server;
 try{
  await initializeDecreia(query);await query('DELETE FROM nm_decreia_jobs WHERE id=$1',[id]);
  await query("INSERT INTO nm_decreia_sessions(id_digest,csrf,expires_at) VALUES($1,'csrf-test',now()+interval '1 hour') ON CONFLICT(id_digest) DO UPDATE SET csrf=EXCLUDED.csrf,expires_at=EXCLUDED.expires_at",[digest('9'.repeat(64))]);
  const app=express();app.use(express.urlencoded({extended:false}));
  const wrap=g=>(req,res,next)=>Promise.resolve(g(req,res,next)).catch(next);
  mountDecreia(app,{query,pool,wrap,page:(t,b)=>b,requireAdmin:(q,s,n)=>s.sendStatus(403),requireCsrf:(q,s,n)=>s.sendStatus(403),csrf:()=>'',limit:(q,s,n)=>n(),audit:async()=>{}});
  server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
  const auth={cookie:'__Host-nm_decreia='+'9'.repeat(64)};
  const x=f(numericPlan());x.data=Buffer.from(x.data.toString()+'\n');
  await storeAttachedOrder(pool,{id,command:'Inventário',scope,files:[x]});
  await createDerivedOrder(pool,id,scope,'inventory');
  const parent=base+'/decreia/pedidos/'+id;
  assert.match(await (await fetch(parent,{headers:auth})).text(),/Executar plano científico anexado/);
  const post=()=>fetch(parent+'/analisar',{method:'POST',headers:{...auth,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({_csrf:'csrf-test',action:'uploaded_plan'}),redirect:'manual'});
  const a=await post();assert.equal(a.status,303);const b=await post();assert.equal(b.headers.get('location'),a.headers.get('location'));
  const child=(await query("SELECT * FROM nm_decreia_jobs WHERE attachment_parent_id=$1 AND mode='plan'",[id])).rows[0];
  assert.equal(child.command,x.data.toString());assert.equal(child.request_sha256,inspectFile(x).sha256);assert.equal(child.attachment_scope,scope);assert.equal(child.status,'BLOCKED_CONFIG');
  assert.equal(await createDerivedOrder(pool,id,other,'uploaded_plan'),null);
  assert.equal((await query('SELECT id FROM nm_decreia_jobs WHERE attachment_parent_id=$1',[id])).rowCount,2);
  assert.match(await (await fetch(parent,{headers:auth})).text(),/Consultar execução do plano anexado/);
 }finally{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await query('DELETE FROM nm_decreia_jobs WHERE id=$1',[id]);await pool.end();}
});

test('GENESIS attached plan admits bounded research, rejects unknown modes and executable paths',()=>{
 const g=(args)=>[{id:'genesis',op:'knowledge_genesis_research',args,deps:[]}];
 const proof={variables:{x:'int'},assumptions:[{op:'>=',args:[{var:'x'},0]}],claim:{op:'>=',args:[{op:'+',args:[{var:'x'},1]},1]}};
 const opts={variables:{x:'int'},assumptions:[{op:'>=',args:[{var:'x'},0]}],goals:[{sense:'min',expr:{var:'x'}}]};
 const model=numericPlan()[1].args.model;
 const rows=Array.from({length:30},(_,i)=>[i,i*i]);
 for(const args of [{mode:'inventory'},{mode:'grounded',request:'Missão privada FrontierOR: descobrir invariantes para Cordeau e Nagy.',profile:'full'},{mode:'binary',model},{mode:'formal',spec:proof},{mode:'optimize',spec:opts},{mode:'regression',inputs:['x'],target:'y',observations:rows},{mode:'observations',model,target:'z',observations:Array.from({length:30},()=>[0,1,1]),spec:{variables:{x0:'int',x1:'int',z:'real'}}}]){
  const plan=g(args),x=f(plan),r=analyzeJson(x.data,inspectFile(x));assert.equal(r.status,'SCIENTIFIC_PLAN_ADMITTED');assert.equal(r.admitted_plan.research_operations,1);assert.match(analysisView({id:'test'},{reports:[r],uploaded_plan:r,scope:'local'},'',null),/Executar plano científico anexado/);
 }
 for(const args of [{mode:'shell'},{mode:'grounded',request:'x',path:'/tmp'},{mode:'grounded',request:'x',profile:'all'},{mode:'grounded',request:'a'.repeat(4097)},{mode:'formal',spec:{variables:{x:'int'},claim:{var:'y'}}},{mode:'formal',spec:{claim:{op:'exec',args:[1]}}},{mode:'regression',inputs:['x'],target:'y',observations:rows,config:{timeout_seconds:121}},{mode:'regression',inputs:['x'],target:'y',observations:rows,config:{script:'bad'}}])assert.equal(admitUploadedPlan(g(args)),null);
 const double=[...g({mode:'inventory'}),{id:'genesis2',op:'knowledge_genesis_research',args:{mode:'inventory'},deps:['genesis']}];assert.equal(admitUploadedPlan(double),null);
 assert.equal(admitUploadedPlan([{id:'coop',op:'knowledge_frontier_cooperative',args:{},deps:[]}]).research_operations,1);
});

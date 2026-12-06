import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {mountDecreia} from '../decreia.mjs';
import {protectPassword,digest} from '../security.mjs';
const code='test-code-only-for-ci-123456789';
const p=protectPassword(code);
const jobId='98765432-1234-4abc-8123-123456789abc';
test('DECREIA independent session, owner-only rotation, CSRF, persisted blocked order',async(t)=>{
 // This scenario explicitly exercises the unconfigured bridge; never inherit production credentials.
 const keys=['DECREIA_GITHUB_REPO','DECREIA_GITHUB_TOKEN','DECREIA_OBSERVATORY_NETWORK'];
 const prior=keys.map(k=>[k,process.env[k]]);
 t.after(()=>{for(const [k,v] of prior){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
 for(const k of keys)delete process.env[k];
 process.env.DECREIA_OBSERVATORY_NETWORK='0';
 const sessions=new Map(),jobs=new Map();
 const app=express();app.use(express.urlencoded({extended:false}));
 app.use((req,res,next)=>{if(req.get('x-test-owner')==='yes')req.actor={stage:2,csrf:'owner-csrf'};next();});
 const requireAdmin=(req,res,next)=>req.actor?.stage===2?next():res.sendStatus(403);
 const requireCsrf=(req,res,next)=>req.body._csrf===req.actor?.csrf?next():res.sendStatus(403);
 const wrap=f=>(req,res,next)=>Promise.resolve(f(req,res,next)).catch(next);
 const query=async(sql,v=[])=>{
   if(sql.startsWith('SELECT id FROM nm_decreia_access'))return {rowCount:1,rows:[{id:1}]};
   if(sql.startsWith('SELECT salt,password_hash'))return {rowCount:1,rows:[{salt:p.salt,password_hash:p.hash}]};
   if(sql.startsWith('SELECT csrf FROM nm_decreia_sessions'))return {rows:sessions.has(v[0])?[{csrf:sessions.get(v[0])}]:[]};
   if(sql.startsWith('DELETE FROM nm_decreia_sessions WHERE expires_at'))return {rowCount:0};
   if(sql.startsWith('INSERT INTO nm_decreia_sessions')){sessions.set(v[0],v[1]);return {rowCount:1};}
   if(sql.startsWith('SELECT id,mode,status'))return {rows:[...jobs.values()]};
   if(sql.startsWith('INSERT INTO nm_decreia_jobs')){if(jobs.has(v[0]))return {rowCount:0,rows:[]};let j={id:v[0],mode:v[1],command:v[2],request_sha256:v[3],status:'RECEIVED',created_at:new Date().toISOString()};jobs.set(j.id,j);return {rowCount:1,rows:[j]};}
   if(sql.startsWith('UPDATE nm_decreia_jobs SET status')){jobs.get(v[0]).status=v[1];return {rowCount:1};}
   if(sql.startsWith('SELECT * FROM nm_decreia_jobs'))return {rows:jobs.has(v[0])?[jobs.get(v[0])]:[]};
   if(sql.startsWith('DELETE FROM nm_decreia_sessions WHERE id_digest')){sessions.delete(v[0]);return {rowCount:1};}
   throw Error('Unexpected query');
 };
 mountDecreia(app,{query,pool:{connect:()=>{throw Error('unexpected connection')}},wrap,page:(t,b)=>b,requireAdmin,requireCsrf,csrf:()=>'<input name="_csrf" value="owner-csrf">',limit:(q,s,n)=>n(),audit:async()=>{}});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 try{
 const base='http://127.0.0.1:'+server.address().port;
 const get=(path,headers={})=>fetch(base+path,{headers,redirect:'manual'});
 const post=(path,body,headers={})=>fetch(base+path,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',...headers},body:new URLSearchParams(body),redirect:'manual'});
 assert.equal((await get('/decreia')).status,303);assert.equal((await get('/decreia/observatorio')).status,303);assert.equal((await get('/decreia/pedidos/'+jobId+'/resultado')).status,303);assert.equal((await get('/admin/decreia/seguranca')).status,403);
 assert.equal((await post('/decreia/entrar',{code:'wrong'})).status,401);
 const login=await post('/decreia/entrar',{code});assert.equal(login.status,303);
 const cookie=login.headers.get('set-cookie');assert.match(cookie,/HttpOnly/i);assert.match(cookie,/Secure/i);assert.match(cookie,/SameSite=Strict/i);
 const auth={cookie:cookie.split(';')[0]},token=auth.cookie.split('=')[1],csrfToken=sessions.get(digest(token));
 const screen=await get('/decreia',auth);assert.equal(screen.status,200);assert.match(await screen.text(),/Histórico de investigação/);const obs=await get('/decreia/observatorio?sort=deadline',auth);assert.equal(obs.status,200);assert.match(await obs.text(),/FrontierOR/);assert.equal((await post('/decreia/observatorio/atualizar',{},auth)).status,403);const pre=await get('/decreia?challenge=frontier',auth);assert.match(await pre.text(),/Investiga FrontierOR/);
 assert.equal((await get('/admin/decreia/seguranca',auth)).status,403);
 assert.equal((await post('/decreia/pedidos',{id:jobId,mode:'natural',command:'x'},auth)).status,403);
 const args={id:jobId,mode:'natural',command:'Resolve a+b=3 com a,b inteiros positivos.',_csrf:csrfToken};
 assert.equal((await post('/decreia/pedidos',args,auth)).status,303);assert.equal(jobs.get(jobId).status,'BLOCKED_CONFIG');
 assert.equal((await post('/decreia/pedidos',args,auth)).status,303);assert.equal(jobs.size,1);
 assert.equal((await get('/decreia/pedidos/'+jobId+'/resultado',auth)).status,404);
 assert.equal((await post('/decreia/sair',{_csrf:csrfToken},auth)).status,303);assert.equal((await get('/decreia',auth)).status,303);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});

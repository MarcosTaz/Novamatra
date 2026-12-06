import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {hash,normalizeOrder,validId,settings,readResultZip,verifyReceipt,client} from '../decreia-bridge.mjs';
const id='98765432-1234-4abc-8123-123456789abc',commit='a'.repeat(40);
const order={id,commit_sha:commit,mode:'natural',command:'Resolve a+b=3 com a,b inteiros positivos.'};
order.request_sha256=hash(order.command);
const raw=JSON.stringify({job_id:id,commit,mode:order.mode,request_sha256:order.request_sha256,status:'WITNESS_FOUND',result_sha256:'b'.repeat(64),result:{witness:[1,2]}});
function zipFile(text,name='console-result.json'){
 const n=Buffer.from(name),p=Buffer.from(text),z=deflateRawSync(p),local=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);
 local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);local.writeUInt32LE(z.length,18);local.writeUInt32LE(p.length,22);local.writeUInt16LE(n.length,26);
 central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(8,10);central.writeUInt32LE(z.length,20);central.writeUInt32LE(p.length,24);central.writeUInt16LE(n.length,28);
 end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(46+n.length,12);end.writeUInt32LE(30+n.length+z.length,16);
 return Buffer.concat([local,n,z,central,n,end]);
}
const json=x=>new Response(JSON.stringify(x),{status:200,headers:{'content-type':'application/json'}});
test('input, UUID, configuration fail closed',()=>{
 assert(validId(id));assert(!validId('x'));assert.equal(settings({}),null);assert.equal(settings({DECREIA_GITHUB_REPO:'https://fake',DECREIA_GITHUB_TOKEN:'t'.repeat(30)}),null);
 assert.equal(normalizeOrder('inventory','ignored').command,'');assert.equal(normalizeOrder('natural',order.command).digest,order.request_sha256);
 assert.throws(()=>normalizeOrder('shell','whoami'));assert.throws(()=>normalizeOrder('natural','x'.repeat(4097)));assert.throws(()=>normalizeOrder('plan','[]'));
});
test('strict single-entry ZIP and exact receipt identity',()=>{
 assert.equal(readResultZip(zipFile(raw)),raw);assert.throws(()=>readResultZip(zipFile(raw,'../console-result.json')));assert.throws(()=>readResultZip(zipFile('x'.repeat(1000001))));
 assert.equal(verifyReceipt(raw,order).status,'WITNESS_FOUND');assert.throws(()=>verifyReceipt(raw,{...order,commit_sha:'c'.repeat(40)}));assert.throws(()=>verifyReceipt(raw,{...order,request_sha256:'0'.repeat(64)}));
});
test('only qualified current main dispatch; no credential in signed artifact download',async()=>{
 const token='test-not-a-real-secret-1234',bytes=zipFile(raw),seen=[];
 const run={id:123,display_title:'DECREIA '+id,head_branch:'main',head_sha:commit,event:'workflow_dispatch',status:'completed',conclusion:'success'};
 const fetcher=async(url,opt)=>{
   const u=String(url);seen.push({u,opt});
   if(u==='https://artifact.invalid/result'){assert(!opt.headers);return new Response(bytes);}
   assert.equal(opt.headers.Authorization,'Bearer '+token);
   if(u.endsWith('/commits/main'))return json({sha:commit});
   if(u.includes('/i101-orchestration.yml/runs'))return json({workflow_runs:[{...run,event:'push'}]});
   if(u.endsWith('/dispatches')){const b=JSON.parse(opt.body);assert.equal(b.ref,'main');assert.equal(b.inputs.expected_commit,commit);assert.equal(b.inputs.command,order.command);return new Response(null,{status:204});}
   if(u.includes('/decreia-console.yml/runs'))return json({workflow_runs:[run]});
   if(u.endsWith('/runs/123/artifacts'))return json({artifacts:[{id:7,name:'decreia-console-result',size_in_bytes:bytes.length,digest:'sha256:'+hash(bytes),expired:false}]});
   if(u.endsWith('/artifacts/7/zip'))return new Response(null,{status:302,headers:{location:'https://artifact.invalid/result'}});
   throw Error('unexpected path '+u);
 };
 const gh=client({repo:'owner/private-repo',token},fetcher);
 assert.equal(await gh.qualifiedCommit(),commit);await gh.dispatch(order);assert.equal((await gh.runFor(order)).id,123);assert.equal((await gh.receipt(order,run)).raw,raw);assert.equal(seen.length,7);
});
test('unqualified and mismatched revisions do not pass',async()=>{
 const gh=client({repo:'owner/private',token:'test'},async u=>String(u).endsWith('/commits/main')?json({sha:commit}):json({workflow_runs:[]}));
 await assert.rejects(gh.qualifiedCommit(),/BASELINE_NOT_QUALIFIED/);await assert.rejects(gh.receipt(order,{head_sha:'b'.repeat(40)}),/RUN_MISMATCH/);
});

test('unified prompt routes without a mode selection',()=>{
 assert.equal(normalizeOrder('auto','Inventário').mode,'inventory');
 assert.equal(normalizeOrder('auto','Resolve a+b=3').mode,'natural');
 assert.equal(normalizeOrder('auto','{"value":7}').mode,'natural');
 assert.equal(normalizeOrder('auto','[1,2]').mode,'natural');
 const plan=JSON.stringify([{id:'a',op:'linear',args:{X:[[1]],y:[2]},deps:[]}]);
 assert.equal(normalizeOrder('auto',plan).mode,'plan');
 assert.throws(()=>normalizeOrder('auto',''));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {residentSettings,residentReady,residentExecute,residentEligible} from '../decreia-resident.mjs';
const config=residentSettings({DECREIA_RESIDENT_ENABLED:'1',DECREIA_RESIDENT_URL:'https://titan-example.onrender.com',DECREIA_RESIDENT_SECRET:'x'.repeat(32)});
const job={id:'a',commit_sha:'1'.repeat(40),mode:'natural',command:'test',request_sha256:'2'.repeat(64)};
test('optional origin and health',async()=>{
 assert.ok(config);assert.equal(residentSettings({}),null);
 assert.equal(residentSettings({DECREIA_RESIDENT_ENABLED:'1',DECREIA_RESIDENT_URL:'https://example.com',DECREIA_RESIDENT_SECRET:'x'.repeat(32)}),null);
 assert.equal(await residentReady(null),false);
 assert.equal(await residentReady(config,async()=>Response.json({status:'ready'})),true);
});
test('direct execution requires exact receipt and no redirects',async()=>{
 const receipt={job_id:job.id,commit:job.commit_sha,mode:job.mode,request_sha256:job.request_sha256,status:'WITNESS_FOUND',result_sha256:'3'.repeat(64),runtime:'I104_RESIDENT_PILOT',preservation:'PASS'};
 const r=await residentExecute(config,job,async(url,opts)=>{assert.equal(opts.redirect,'error');assert.equal(JSON.parse(opts.body).commit,job.commit_sha);return Response.json(receipt);});
 assert.equal(r.status,'WITNESS_FOUND');
 await assert.rejects(residentExecute(config,job,async()=>Response.json({...receipt,commit:'0'.repeat(40)})),/RECEIPT_MISMATCH/);
});

test('resident revision is verified before dispatch; natural research uses qualified async worker',async()=>{
 const good=async(_url,opt)=>{assert.equal(opt.headers.Authorization,'Bearer '+config.token);return Response.json({status:'ready',commit:job.commit_sha});};
 assert.equal(await residentReady(config,good,job.commit_sha),true);
 assert.equal(await residentReady(config,good,'0'.repeat(40)),false);
 assert.equal(await residentReady(config,async()=>Response.json({status:'ready'}),job.commit_sha),false);
 assert.equal(residentEligible({mode:'inventory'}),true);
 assert.equal(residentEligible({mode:'natural',command:'Resolve autonomamente'}),false);
 assert.equal(residentEligible({mode:'plan'}),false);
});

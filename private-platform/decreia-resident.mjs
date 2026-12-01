// Optional resident runtime: no fallback after an execution request has been sent.
import {verifyReceipt} from './decreia-bridge.mjs';
export function residentSettings(env=process.env){
 if(env.DECREIA_RESIDENT_ENABLED!=='1')return null;
 const token=env.DECREIA_RESIDENT_SECRET||'';
 try{const u=new URL(env.DECREIA_RESIDENT_URL||'');if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash||!/^[-a-z0-9]+\.onrender\.com$/.test(u.hostname)||token.length<32)return null;return {url:u.origin,token};}catch{return null;}
}
async function body(res,limit){
 if(!res.body)throw Error('EMPTY_BODY');
 let n=0;const chunks=[];for await(const chunk of res.body){n+=chunk.byteLength;if(n>limit)throw Error('BODY_LIMIT');chunks.push(Buffer.from(chunk));}
 return Buffer.concat(chunks).toString('utf8');
}
export async function residentReady(config,fetcher=fetch){
 if(!config)return false;
 try{const res=await fetcher(config.url+'/health',{redirect:'error',signal:AbortSignal.timeout(1800)});if(!res.ok)return false;return JSON.parse(await body(res,4096)).status==='ready';}catch{return false;}
}
export async function residentExecute(config,job,fetcher=fetch){
 const res=await fetcher(config.url+'/v1/execute',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},body:JSON.stringify({job_id:job.id,commit:job.commit_sha,mode:job.mode,command:job.command}),signal:AbortSignal.timeout(30000)});
 if(!res.ok)throw Error('RESIDENT_HTTP_'+res.status);
 const raw=await body(res,1_000_000);const r=JSON.parse(raw);
 if(r.runtime!=='I104_RESIDENT_PILOT'||r.preservation!=='PASS')throw Error('RESIDENT_INVALID');
 return verifyReceipt(raw,job);
}

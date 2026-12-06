// Server-only bridge. The scientific source stays in the private TITAN repository.
import {createHash} from 'node:crypto';
import {inflateRawSync} from 'node:zlib';
const WORKFLOW='decreia-console.yml', GATE='i101-orchestration.yml';
export const hash=v=>createHash('sha256').update(v).digest('hex');
export const validId=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
export function settings(env=process.env){
 const repo=env.DECREIA_GITHUB_REPO||'', token=env.DECREIA_GITHUB_TOKEN||'';
 return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)&&token.length>=20?{repo,token}:null;
}
export function detectMode(command){
 const t=command.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[.!?]+$/,'').trim();
 if(['inventario','estado do motor','inventario e estado do motor','mostra o inventario','mostra as capacidades'].includes(t))return 'inventory';
 // Recognize only the existing typed DAG contract, not arbitrary JSON or source code.
 if(t.startsWith('[')){
   try{
     const p=JSON.parse(command),seen=new Set();
     if(Array.isArray(p)&&p.length>=1&&p.length<=12&&p.every(n=>{
       if(!n||typeof n!=='object'||Array.isArray(n)||Object.keys(n).sort().join(',')!=='args,deps,id,op'||typeof n.id!=='string'||!/^[a-zA-Z0-9_-]{1,60}$/.test(n.id)||seen.has(n.id)||typeof n.op!=='string'||!/^[a-zA-Z0-9_]{1,120}$/.test(n.op)||!n.args||typeof n.args!=='object'||Array.isArray(n.args)||!Array.isArray(n.deps)||!n.deps.every(d=>typeof d==='string'&&seen.has(d)))return false;
       seen.add(n.id);return true;
     }))return 'plan';
   }catch{}
 }
 return 'natural';
}
export function normalizeOrder(mode,command){
 if(mode==='auto'&&typeof command==='string')mode=detectMode(command);
 if(!['natural','plan','inventory'].includes(mode)||typeof command!=='string')throw new Error('INVALID_ORDER');
 if(mode==='inventory')command='';
 if(Buffer.byteLength(command,'utf8')>12000||mode==='natural'&&(!command.trim()||command.length>4096))throw new Error('REQUEST_LIMIT');
 if(mode==='plan'){
   const v=JSON.parse(command);
   if(!Array.isArray(v)||v.length<1||v.length>12)throw new Error('PLAN_LIMIT');
 }
 return {mode,command,digest:hash(command)};
}
class ApiError extends Error{constructor(status){super('GITHUB_HTTP_'+status);this.status=status;}}
async function boundedBody(res,limit){
 const chunks=[];let n=0;
 if(!res.body)throw new Error('EMPTY_BODY');
 for await(const chunk of res.body){n+=chunk.byteLength;if(n>limit)throw new Error('BODY_LIMIT');chunks.push(Buffer.from(chunk));}
 return Buffer.concat(chunks);
}
export function readResultZip(b){
 // The runner produces exactly one JSON file. Never extract paths to disk.
 if(!Buffer.isBuffer(b)||b.length<22||b.length>2_000_000)throw new Error('ZIP_SIZE');
 let end=-1;
 for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(b.readUInt32LE(i)===0x06054b50&&i+22+b.readUInt16LE(i+20)===b.length){end=i;break;}
 if(end<0||b.readUInt16LE(end+4)!==0||b.readUInt16LE(end+6)!==0||b.readUInt16LE(end+8)!==1||b.readUInt16LE(end+10)!==1)throw new Error('ZIP_DIRECTORY');
 const off=b.readUInt32LE(end+16),size=b.readUInt32LE(end+12);
 if(off+size!==end||off+46>end||b.readUInt32LE(off)!==0x02014b50)throw new Error('ZIP_CENTRAL');
 const method=b.readUInt16LE(off+10),flags=b.readUInt16LE(off+8),compressed=b.readUInt32LE(off+20),plain=b.readUInt32LE(off+24);
 const nameLen=b.readUInt16LE(off+28),extra=b.readUInt16LE(off+30),comment=b.readUInt16LE(off+32),local=b.readUInt32LE(off+42);
 if(flags&1||![0,8].includes(method)||plain>1_000_000||off+46+nameLen+extra+comment!==end||b.subarray(off+46,off+46+nameLen).toString('utf8')!=='console-result.json')throw new Error('ZIP_ENTRY');
 if(local+30>off||b.readUInt32LE(local)!==0x04034b50||b.readUInt16LE(local+8)!==method)throw new Error('ZIP_LOCAL');
 const n=b.readUInt16LE(local+26),x=b.readUInt16LE(local+28),start=local+30+n+x;
 if(start+compressed>off||b.subarray(local+30,local+30+n).toString('utf8')!=='console-result.json')throw new Error('ZIP_LOCAL_NAME');
 const raw=method===0?b.subarray(start,start+compressed):inflateRawSync(b.subarray(start,start+compressed),{maxOutputLength:1_000_000});
 if(raw.length!==plain)throw new Error('ZIP_LENGTH');
 return new TextDecoder('utf-8',{fatal:true}).decode(raw);
}
export function verifyReceipt(raw,job){
 const r=JSON.parse(raw);
 if(!r||r.job_id!==job.id||r.commit!==job.commit_sha||r.mode!==job.mode||r.request_sha256!==job.request_sha256||typeof r.status!=='string'||!/^[a-f0-9]{64}$/.test(r.result_sha256||''))throw new Error('RECEIPT_MISMATCH');
 return {raw,status:r.status,receipt_sha256:hash(raw)};
}
export function client(config,fetcher=fetch){
 if(!config)throw new Error('NOT_CONFIGURED');
 const base='https://api.github.com/repos/'+config.repo;
 async function call(path,opts={}){
   const res=await fetcher(base+path,{method:opts.method||'GET',redirect:'error',headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+config.token,'X-GitHub-Api-Version':'2022-11-28','User-Agent':'NovaMatra-DECREIA',...(opts.body?{'Content-Type':'application/json'}:{})},...(opts.body?{body:JSON.stringify(opts.body)}:{}),signal:AbortSignal.timeout(12000)});
   if(!res.ok)throw new ApiError(res.status);
   if(res.status===204)return null;
   return JSON.parse((await boundedBody(res,3_000_000)).toString('utf8'));
 }
 async function qualifiedCommit(){
   const c=await call('/commits/main'),sha=c.sha;
   if(!/^[a-f0-9]{40}$/.test(sha||''))throw new Error('COMMIT_UNKNOWN');
   const runs=await call('/actions/workflows/'+GATE+'/runs?branch=main&head_sha='+sha+'&per_page=20');
   if(!runs.workflow_runs?.some(r=>r.head_sha===sha&&r.head_branch==='main'&&r.event==='push'&&r.status==='completed'&&r.conclusion==='success'))throw new Error('BASELINE_NOT_QUALIFIED');
   return sha;
 }
 async function dispatch(job){
   // No shell interpolation. The runner independently checks the exact commit.
   return call('/actions/workflows/'+WORKFLOW+'/dispatches',{method:'POST',body:{ref:'main',inputs:{job_id:job.id,mode:job.mode,command:job.command,expected_commit:job.commit_sha,...(typeof job.public_evidence_seed==='string'&&job.public_evidence_seed!=='[]'?{public_evidence_seed:job.public_evidence_seed}:{})}}});
 }
 async function runFor(job){
   if(job.run_id){const r=await call('/actions/runs/'+job.run_id);return r;}
   const q=await call('/actions/workflows/'+WORKFLOW+'/runs?branch=main&event=workflow_dispatch&per_page=50');
   const matches=(q.workflow_runs||[]).filter(r=>r.display_title==='DECREIA '+job.id);
   if(matches.length>1)throw new Error('AMBIGUOUS_RUN');
   return matches[0]||null;
 }
 async function receipt(job,run){
   if(run.head_sha!==job.commit_sha||run.display_title!=='DECREIA '+job.id||run.event!=='workflow_dispatch'||run.head_branch!=='main')throw new Error('RUN_MISMATCH');
   if(run.conclusion!=='success')throw new Error('RUN_FAILED');
   const {artifacts=[]}=await call('/actions/runs/'+run.id+'/artifacts');
   const eligible=artifacts.filter(x=>x.name==='decreia-console-result'&&!x.expired);
   if(eligible.length!==1)throw new Error('ARTIFACT_MISSING_OR_EXPIRED');
   const a=eligible[0];
   if(!Number.isSafeInteger(a.id)||a.size_in_bytes>2_000_000||!/^sha256:[a-f0-9]{64}$/.test(a.digest||''))throw new Error('ARTIFACT_METADATA');
   const redirect=await fetcher(base+'/actions/artifacts/'+a.id+'/zip',{headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+config.token,'X-GitHub-Api-Version':'2022-11-28','User-Agent':'NovaMatra-DECREIA'},redirect:'manual',signal:AbortSignal.timeout(12000)});
   if(redirect.status!==302&&redirect.status!==307)throw new Error('ARTIFACT_REDIRECT');
   const u=new URL(redirect.headers.get('location')||'');
   if(u.protocol!=='https:'||u.username||u.password)throw new Error('ARTIFACT_URL');
   // The signed storage URL receives no GitHub credential.
   const response=await fetcher(u,{redirect:'error',signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw new Error('ARTIFACT_DOWNLOAD');
   const bytes=await boundedBody(response,2_000_000);
   if('sha256:'+hash(bytes)!==a.digest)throw new Error('ARTIFACT_HASH_MISMATCH');
   return verifyReceipt(readResultZip(bytes),job);
 }
 return {qualifiedCommit,dispatch,runFor,receipt};
}

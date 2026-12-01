// I113: seed only public, verified WDI response bytes from private stored receipts.
import {hash} from './decreia-bridge.mjs';
function allowed(url){
 try{const u=new URL(url);return u.protocol==='https:'&&u.host==='api.worldbank.org'&&!u.username&&!u.password&&!u.hash&&/^\/v2\/(?:country(?:\/[A-Z]{3}(?:;[A-Z]{3}){0,3}\/indicator\/[A-Z0-9_.-]{1,60})?|indicator\/[A-Z0-9_.-]{1,60})$/.test(u.pathname)&&u.searchParams.get('format')==='json'&&[...u.searchParams.keys()].every(k=>['format','source','date','per_page'].includes(k)&&u.searchParams.getAll(k).length===1);}catch{return false;}
}
export function evidenceSeed(rows,now=Date.now()){
 const candidates=new Map();
 for(const j of rows||[]){
   try{
     if(typeof j.result_raw!=='string'||Buffer.byteLength(j.result_raw)>1_000_000||hash(j.result_raw)!==j.receipt_sha256)continue;
     const r=JSON.parse(j.result_raw);
     if(r.job_id!==j.id||r.commit!==j.commit_sha||r.mode!=='natural'||r.request_sha256!==j.request_sha256||r.preservation!=='PASS')continue;
     const e=r.result||{};
     const datasets=[e.dataset,...(Array.isArray(e.series)?e.series.slice(0,4).map(s=>s.dataset):[]),...(Array.isArray(e.provenance)?e.provenance.slice(0,24):[])];
     for(const x of datasets){
       if(!x||!allowed(x.url)||typeof x.raw_json!=='string'||Buffer.byteLength(x.raw_json)>400000||hash(x.raw_json)!==x.sha256)continue;
       const t=Date.parse(x.retrieved_at);if(!Number.isFinite(t)||t>now||now-t>21600000)continue;
       const old=candidates.get(x.url);if(old&&Date.parse(old.retrieved_at)>=t)continue;
       candidates.set(x.url,{url:x.url,raw_json:x.raw_json,sha256:x.sha256,retrieved_at:x.retrieved_at});
     }
   }catch{}
 }
 const result=[];
 for(const x of [...candidates.values()].sort((a,b)=>a.url.includes('/country/')===b.url.includes('/country/')?Date.parse(b.retrieved_at)-Date.parse(a.retrieved_at):a.url.includes('/country/')?-1:1)){
   if(result.length>=8)break;
   if(Buffer.byteLength(JSON.stringify([...result,x]),'utf8')<=42000)result.push(x);
 }
 return JSON.stringify(result);
}

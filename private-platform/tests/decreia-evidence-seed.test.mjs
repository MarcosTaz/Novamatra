import test from 'node:test';
import assert from 'node:assert/strict';
import {hash} from '../decreia-bridge.mjs';
import {evidenceSeed} from '../decreia-evidence-seed.mjs';
const now=Date.now();
function job(url,stamp=now){
 const raw_json='[{"pages":1},[]]';
 const result_raw=JSON.stringify({job_id:'j',commit:'c',mode:'natural',request_sha256:'q',preservation:'PASS',result:{dataset:{url,raw_json,sha256:hash(raw_json),retrieved_at:new Date(stamp).toISOString()}}});
 return {id:'j',commit_sha:'c',request_sha256:'q',result_raw,receipt_sha256:hash(result_raw)};
}
const u='https://api.worldbank.org/v2/country/USA/indicator/SP.POP.TOTL?format=json&source=2&date=1960%3A2024&per_page=300';
test('valid public receipt seed',()=>assert.equal(JSON.parse(evidenceSeed([job(u)],now)).length,1));
test('reject expired, invalid receipt or nonpublic URL',()=>{
 assert.equal(evidenceSeed([job(u,now-21600001),{...job(u),receipt_sha256:'bad'},job('https://example.com/data')],now),'[]');
});

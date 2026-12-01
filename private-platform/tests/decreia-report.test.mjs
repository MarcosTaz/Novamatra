import test from 'node:test';
import assert from 'node:assert/strict';
import {reportModel,readerHTML,reportHTML,reportText} from '../decreia-report.mjs';
function job(status,result){return {id:'test',command:'Pergunta <script>alert(1)</script>',receipt_sha256:'abc',result_raw:JSON.stringify({status,result,commit:'123',native_status:'ORIGINAL_SUBMOTOR_INVENTORY_INCOMPLETE'})};}
test('missing evidence is never reported as a factual result',()=>{
 const m=reportModel(job('EVIDENCE_REQUIRED',{answer:null,plan:{sources:[{name:'IPMA',url:'https://www.ipma.pt/',scope:'Potential'}]}}));
 assert.match(m.answer,/não é possível/);
 assert.match(readerHTML(m),/Fonte potencial/);
 assert.match(reportText(m),/SHA-256/);
 assert.match(reportHTML(m),/&lt;script&gt;/);
 assert.doesNotMatch(reportHTML(m),/<script>/);
});
test('clarification is readable and unsafe links stay inert',()=>{
 const m=reportModel(job('CLARIFICATION_REQUIRED',{question:'Qual região?',plan:{sources:[{name:'<img>',url:'javascript:alert(1)'}]}}));
 assert.match(readerHTML(m),/Qual região/);
 assert.doesNotMatch(readerHTML(m),/href="javascript:/);
 assert.match(readerHTML(m),/&lt;img&gt;/);
});
test('witness is not confused with completeness',()=>{
 const m=reportModel(job('WITNESS_FOUND',{detail:{witness:[-4,-3],complete:false}}));
 assert.match(m.answer,/-4,-3/);
 assert.match(m.limits.join(' '),/enumeração completa/);
});
test('candidate testing is not admission',()=>{
 const m=reportModel(job('CANDIDATE_TESTED',{qualification:{passed:156,total:156},admission:'BLOCKED_PENDING_INTEGRATION_REVIEW'}));
 assert.match(m.answer,/156\/156/);
 assert.match(m.limits.join(' '),/BLOCKED/);
});

test('proof frontier report distinguishes bounded feasibility from optimality',()=>{
 const model=(qualification,complete_coverage=true)=>reportModel(job('EXECUTED',{results:{f:{origin:'I114_PROOF_FRONTIER',result:{queries:100,unique_obligations:8,cost:6,lower_bound:4,qualification,complete_coverage}}}}));
 assert.match(model('OPTIMAL_FINITE_MODEL').answer,/Ótimo demonstrado no modelo/);
 assert.match(model('FEASIBLE_NOT_PROVEN_OPTIMAL').answer,/optimalidade ainda não demonstrada/);
 assert.match(model('INFEASIBLE',false).answer,/inviável/);
 assert.match(model('OPTIMAL_FINITE_MODEL').limits.join(' '),/Não adquire dados externos/);
});

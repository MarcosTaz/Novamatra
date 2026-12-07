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

test('open missions report actual bounded results, not global novelty',()=>{
 const m=reportModel(job('OPEN_MISSION_QUALIFIED',{answer:'Investigação executada',plan:{intent:'OPEN_ALGORITHM_MISSION'},discovery:{candidates:16,heldout:{checked:72,failures:[],work:20},baseline_heldout:{work:30},work_reduction_pct:33.33,algorithm:['gcd','<script>'],metric:'logical work, not timing',automatic_admission:false}}));
 assert.match(m.answer,/Investigação executada/);assert.match(readerHTML(m),/72/);assert.match(readerHTML(m),/33.33%/);assert.doesNotMatch(readerHTML(m),/<script>/);assert.match(m.limits.join(' '),/não foi instalado/);
 const n=reportModel(job('OPEN_MISSION_DOMAIN_UNRESOLVED',{answer:'Alvo ainda não traduzido'}));assert.match(n.answer,/Alvo ainda/);
});

test('mission receipt separates contract, executed archived cases and unmeasured score',()=>{
 const m=reportModel(job('MISSION_PARTIALLY_EXECUTED',{answer:'Missão aceite.',plan:{target_score:'1.500',reported_baseline_score:'1.008537',baseline_revision:'R176',coverage:{clauses_preserved:1,unmapped:0},clauses:[{text:'<script>Teste',section:'requirement'}]},mission:{experiments:{Hoffman:{variables_before:25,variables_after:0,objective:'16',status:'VERIFIED_FEASIBLE',optimality:'proved'}},blockers:[{problem:'Nagy',reason:'NO_ADAPTER'}],official_score:null,requested_resource_limits_certified:false}}));
 const html=readerHTML(m);assert.match(html,/25 → 0/);assert.match(html,/Nagy/);assert.match(html,/Não medida/);assert.match(html,/1.500/);assert.doesNotMatch(html,/<script>/);assert.match(m.limits.join(' '),/não foram certificados/);
});

test('natural compound consultation exposes certified solutions and gaps separately',()=>{
 const m=reportModel(job('CONSULTATION_PARTIAL',{consultation:{completed:2,requested:3,automatic_admission:false,tasks:[
   {contract:{source:'Minimiza 3x+2y'},result:{status:'CERTIFIED',objective:'2',optimality:'proved',assignment:{x:0,y:1}}},
   {contract:{source:'Resolve o sistema'},result:{status:'CERTIFIED',selected_engine:'I140',solution:{x:[{rate:'0',power:0,coefficient:'1'},{rate:'0',power:1,coefficient:'3'}]},experiments:[{engine:'I141',verified:true}]}},
   {contract:{source:'<script>Consulta desconhecida'},result:{status:'UNRESOLVED',reason:'NO_QUALIFIED_TRANSLATION'}}
 ]}}));
 const html=readerHTML(m);assert.match(html,/2 de 3/);assert.match(html,/x = 0, y = 1/);assert.match(html,/x\(t\) = 1 \+ 3 · t/);assert.match(html,/I141 — verificado/);assert.match(html,/NO_QUALIFIED_TRANSLATION/);assert.doesNotMatch(html,/<script>/);assert.match(m.limits.join(' '),/não compreensão semântica universal/);
});

test('Omega R4 report shows independent replay and distinguishes deferred frontier',()=>{
 const fixture={chart:{model:{n:2},free:[0]},certificate_replayed:true,search:{certificate:{objective:-5,witness:[-1,4],count:3,complete:true,sha256:'proof'},telemetry:{processed:7,leaf_evaluations:3,open_boxes:0,cuts:{bound:2,contradiction:1}}},coverage:{not_executed:[]},memory_scope:'Isolated per request'};
 const m=reportModel(job('OMEGA_FIBRE_CERTIFIED',{answer:'Ótimo da fibra certificada',omega:{evidence:fixture,names:['x','y']}}));
 const a=readerHTML(m);assert.match(a,/2 → 1/);assert.match(a,/Ótimo certificado: -5/);assert.match(a,/Contagem exata: 3/);assert.match(a,/Partição completa e verificada/);
 const n=reportModel(job('OMEGA_FIBRE_PARTIAL',{answer:'Investigação incompleta',omega:{evidence:{...fixture,search:{...fixture.search,certificate:{...fixture.search.certificate,complete:false,count:null}}}}}));
 const b=readerHTML(n);assert.match(b,/Melhor objetivo encontrado/);assert.match(b,/Fronteira não concluída/);assert.doesNotMatch(b,/Ótimo certificado:/);assert.match(n.limits.join(' '),/fronteira ainda está aberta/);
 const inv=reportModel(job('OMEGA_INVARIANTS_VERIFIED',{answer:'Verificado',omega:{names:['<script>','y'],evidence:{invariants:[{terms:[[[2,0],-1],[[0,1],1]],sha256:'h'}],degree:2}}}));
 assert.match(readerHTML(inv),/&lt;script&gt;/);assert.doesNotMatch(readerHTML(inv),/<script>/);
});

test('derived Frontier comparison reports measured rows, candidate decisions and score separately',()=>{
 const r={status:'OK',baseline:{valid_executions:6,executions:6,rows:[{problem:'Nagy',instance:'tiny_instance',mode:'r176',objective:7,eligible:true,wall:0.1}]},trials:{valid_executions:2,executions:2,rows:[{problem:'Nagy',instance:'tiny_instance',mode:'r181',objective:7,eligible:true,wall:0.2}]},family_choices:{Nagy:{selection:'r176',reason:'NO_MEASURED_OBJECTIVE_GAIN'}},public_score:null,official_score:null,scope:'public experiment'};
 const m=reportModel(job('EXECUTED',{results:{f:{origin:'R180_PRIVATE_COMPETITIVE_BRIDGE',result:r}}}));
 const html=readerHTML(m);assert.match(html,/6\/6 execuções de referência válidas/);assert.match(html,/NO_MEASURED_OBJECTIVE_GAIN/);assert.match(html,/Nagy \/ tiny_instance/);assert.match(html,/Pontuação oficial: não medida/);assert.match(m.limits.join(' '),/não promovem/);
});

test('chemical comparison report separates molecular percentages from atomic fractions and shows sources',()=>{
 const r={answer:'Comparação calculada',plan:{sources:[{name:'NASA',url:'https://example.org/data',scope:'snapshot'}]},composition:{rows:[{name:'<script>Terra',reported_volume_percent:{N2:'78.08'},atom_percent:{N:78.44}}],pairs:[{left:'Terra',right:'Marte',atomic_similarity_percent:20.5,shared_elements:['N','O']}],method:'overlap',scope:'nominal',certificate_sha256:'abc'}};
 const m=reportModel(job('COMPOSITION_COMPARISON_VERIFIED',r));const html=readerHTML(m);
 assert.match(html,/Composição molecular e atómica/);assert.match(html,/78.440%/);assert.match(html,/20.500%/);assert.match(html,/Dados de referência incorporados/);assert.doesNotMatch(html,/<script>/);assert.match(m.limits.join(' '),/tempo real/);
});

test('semantic candidates distinguish actual capabilities and missing adapters',()=>{
 const r={semantic:{selection_method:'lexical_similarity',registered_operations:180,mapped_domains:15,candidates:[{domain:'materials',operation:null,required_evidence:['measurements'],source_candidate:'https://materialsproject.org/'},{domain:'<script>',operation:'knowledge_compare_series',required_evidence:['units'],source_candidate:'javascript:alert(1)'}],scope:'Sources not acquired'}};
 const m=reportModel(job('CLARIFY',r));const html=readerHTML(m);
 assert.match(html,/Interpretação transversal/);assert.match(html,/Sem adaptador qualificado/);assert.match(html,/knowledge_compare_series/);assert.doesNotMatch(html,/<script>|href="javascript:/);assert.match(html,/Não foi autorizada execução/);
 const n=reportModel(job('SEMANTIC_DATA_EXECUTED',{answer:'Executado',semantic_execution:{status:'OK',operation:'knowledge_chemical_composition',result:{pairs:[{left:'a',right:'b',atomic_similarity_percent:40}]}}}));
 assert.match(readerHTML(n),/a \/ b: 40%/);
});

test('adaptive mission reports fresh case receipts without archived labels or claims of novelty',()=>{
 const trial={eligible:true,proof_replayed:false,best_sha256:'w',events:[{operator:'<script>',execution:{exit:0}}]};
 const cases=[{instance:'tiny_instance',structure:'exact_cover',objective:16,verified:true,elapsed_seconds:2.5,selected_witness_sha256:'w',trials:[trial]}];
 const experiments={Hoffman:{status:'VERIFIED_FEASIBLE',cases}};
 const m=reportModel(job('MISSION_PARTIALLY_EXECUTED',{answer:'Investigação executada',plan:{clauses:[{text:'Resolve',section:'goal'}]},mission:{experiments,official_score:null,scientific_handoff:{experiments,executed_experiments:1,verified_cases:1,capabilities_used:['<script>'],new_solver_discovery:false,generalization:'NOT_TESTED',cross_trial_verified_handoffs:0}}}));
 const html=readerHTML(m);
 assert.match(html,/Experiências executadas: <strong>1/);
 assert.match(html,/Hoffman \/ tiny_instance/);
 assert.match(html,/Solução verificada — ótimo não demonstrado/);
 assert.match(html,/Não foi demonstrada a génese/);
 assert.doesNotMatch(html,/Modelo arquivado|<script>/);
 const unknown=reportModel(job('MISSION_ACCEPTED_GAPS',{plan:{clauses:[]},mission:{experiments:{},scientific_handoff:{executed_experiments:0,verified_cases:0,capabilities_used:[],new_solver_discovery:false}}}));
 assert.match(readerHTML(unknown),/Não existem experiências executadas com recibo/);
});

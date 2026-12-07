// Evidence-first reader report. All receipt text remains data, never markup.
import {escapeHTML as h} from './security.mjs';
import {seriesChart} from './decreia-chart.mjs';
export function reportModel(job){
 const receipt=JSON.parse(job.result_raw),r=receipt.result||{},p=r.plan||{};
 let answer,limits=[];
 switch(receipt.status){
 case 'ANSWER_SUPPORTED':answer=typeof r.answer==='string'?r.answer:'Resultado com evidência registada.';break;
 case 'PARTIAL_EVIDENCE':answer=typeof r.answer==='string'?r.answer:'Resultado parcial.';limits.push('A cobertura temporal é incompleta; não é uma conclusão para todo o intervalo.');break;
 case 'CLARIFICATION_REQUIRED':answer=r.question||'É necessário esclarecer o pedido.';break;
 case 'RELATIONAL_REFERENCE_ANSWER':answer=r.answer||'Comparação baseada em dados de referência.';limits.push('A conclusão limita-se ao contexto e aos valores documentados; não demonstra cobertura universal.');break;
 case 'RELATIONAL_STRUCTURED_CLAIM_ANSWER':answer=r.answer||'Comparação de declarações estruturadas.';limits.push('As referências subjacentes não foram verificadas independentemente.');break;
 case 'RELATIONAL_SOURCES_DISCOVERED':answer='Foram localizadas referências para investigar a relação. Ainda não há evidência suficiente para responder.';break;
 case 'RELATIONAL_EVIDENCE_REQUIRED':{const v=r.plan||{};answer='Relação identificada entre '+JSON.stringify(v.entities||[])+' quanto à propriedade '+(v.property||'(a especificar)')+'. '+(r.question||'');limits.push('A interpretação é uma hipótese; ainda não existem observações comparáveis para confirmar ou refutar a relação.');break;}
 case 'RESEARCH_PLAN_READY':answer='Plano de investigação preparado localmente. '+(r.question||'');limits.push('Ainda não foram obtidos dados científicos qualificados.');break;
 case 'INCONSISTENT':{const p=r.detail?.contradictions?.[0];answer=p?.kind==='BETWEEN_CONSECUTIVE_INTEGER_POWERS'?'O sistema não tem solução inteira: '+p.lower+' < '+p.absolute_value+' < '+p.upper+'; não existe raiz inteira de ordem '+p.power+'.':'O motor identificou uma contradição. Consulte a demonstração técnica.';break;}
 case 'EVIDENCE_REQUIRED':answer='Ainda não é possível determinar uma resposta fundamentada. Faltam dados comparáveis e verificados.';break;
 case 'CLARIFY':answer='O pedido necessita de esclarecimento ou excede a interpretação atualmente disponível.';break;
 case 'SOURCES_DISCOVERED':answer='Foram localizadas '+(r.discovery?.records?.length||0)+' referências bibliográficas. Estas referências ainda não demonstram uma conclusão.';break;
 case 'AFFINE_INVARIANTS_PROVEN':{const v=r.discovery?.reduction||{};answer='Invariantes afins certificados: '+(v.rows_before??'?')+' equações reduzidas a '+(v.rows_after??'?')+', dimensão livre '+(v.dimension??'?')+'.';limits.push('Equivalência exata para sistemas lineares com coeficientes racionais; não abrange sistemas não lineares.');break;}
 case 'CONDITIONAL_PRIMITIVE_PROVEN':{const v=r.discovery?.conditional_result||{};answer='Implicação condicional demonstrada no modelo: '+(v.before??'?')+' obrigações reduzidas a '+(v.after??'?')+', com custo '+(v.cost??'?')+'.';limits.push('A equivalência é garantida apenas para os custos não negativos e o limite de custo especificado no modelo.');break;}
 case 'PRIMITIVE_PROVEN':answer='Regra matemática selecionada e demonstrada: '+(r.discovery?.theorem||'')+' Foram avaliadas '+(r.discovery?.grammar_size||0)+' regras candidatas; '+(r.discovery?.refuted_rules||0)+' refutadas.';limits.push('Síntese limitada à gramática booleana indicada; não constitui prova de originalidade científica mundial.');break;
 case 'ALGORITHM_POLICY_QUALIFIED':answer='Política algorítmica qualificada automaticamente: '+JSON.stringify(r.discovery?.policy||{})+'. Validação reservada: '+(r.discovery?.heldout?.checked||0)+' problemas; falhas: '+(r.discovery?.heldout?.failures?.length||0)+'.';limits.push('Seleção limitada a combinações de primitivas algorítmicas existentes. Não demonstra invenção autónoma irrestrita nem aceleração de rede.');break;
 case 'OMEGA_INVARIANTS_VERIFIED':
 case 'OMEGA_FIBRE_CERTIFIED':
 case 'OMEGA_FIBRE_PARTIAL':
 case 'OMEGA_CONTRACT_GAP':
   answer=typeof r.answer==='string'?r.answer:'Consultar o contrato e a evidência Ω∞.';
   limits.push('O resultado Ω∞ refere-se ao modelo explícito e à fibra invariante selecionada; não demonstra alcançabilidade, novidade mundial ou uma pontuação oficial.');
   if(r.omega?.evidence?.memory_scope)limits.push(r.omega.evidence.memory_scope);
   if(receipt.status==='OMEGA_FIBRE_PARTIAL')limits.push('A fronteira ainda está aberta. Não existe certificado de ótimo global.');
   break;
 case 'NEURAL_TRANSLATION_REVIEW':
 case 'NEURAL_UNSUPPORTED':
 case 'NEURAL_UNAVAILABLE':
   answer=typeof r.answer==='string'?r.answer:'Tradução neural não certificada.';
   limits.push('Nenhuma tradução não confirmada constitui uma prova ou execução científica.');
   break;
 case 'SEMANTIC_DATA_EXECUTED':
 case 'SEMANTIC_DATA_UNRESOLVED':
   answer=r.answer||'Consultar o contrato de dados e a execução.';
   limits.push('O cálculo opera sobre dados explicitamente fornecidos; não valida a autenticidade das fontes.');
   break;
 case 'COMPOSITION_COMPARISON_VERIFIED':
   answer=typeof r.answer==='string'?r.answer:'Composições químicas comparadas.';
   limits.push('Valores nominais de referência, com normalização das espécies listadas. A verificação aritmética não valida independentemente as medições nem demonstra causalidade.');
   limits.push('Não foi feita aquisição de dados em tempo real nesta execução.');
   break;
 case 'CONSULTATION_CERTIFIED':
 case 'CONSULTATION_PARTIAL':
 case 'CONSULTATION_UNRESOLVED':
   answer=(r.consultation?.completed??0)+' de '+(r.consultation?.requested??0)+' tarefas com solução certificada ou admissível. Consulte a análise individual.';
   limits.push('Certificação relativa aos modelos matemáticos traduzidos, não compreensão semântica universal.');
   if(r.consultation?.automatic_admission===false)limits.push('Não foi feita admissão permanente de novos algoritmos.');
   break;
 case 'LOCAL_SEMANTIC_PLAN_PROPOSED':
 case 'LOCAL_SEMANTIC_PLAN_UNAVAILABLE':
   answer=typeof r.answer==='string'?r.answer:'Interpretação local por confirmar.';
   limits.push('A proposta semântica não equivale a uma execução ou prova científica.');
   break;
 case 'MISSION_PARTIALLY_EXECUTED':
 case 'MISSION_ACCEPTED_GAPS':
   answer=typeof r.answer==='string'?r.answer:'Missão recebida; consulte as obrigações e o estado de execução.';
   limits.push('O contrato preserva os requisitos; a classificação de cláusulas não equivale a compreensão semântica integral.');
   if(r.mission?.official_score==null)limits.push('Não foi medida uma pontuação oficial.');
   if(r.mission?.requested_resource_limits_certified===false)limits.push('Os limites oficiais de recursos não foram certificados nesta execução.');
   if(r.mission?.scientific_handoff?.new_solver_discovery===false)limits.push('A execução de operadores existentes não demonstra a invenção autónoma de um novo algoritmo.');
   break;
 case 'OPEN_MISSION_QUALIFIED':
 case 'OPEN_MISSION_NO_ADVANTAGE':
 case 'OPEN_MISSION_REFUTED':
 case 'OPEN_MISSION_DOMAIN_UNRESOLVED':
   answer=typeof r.answer==='string'?r.answer:'Missão registada; consulte o estado da investigação.';
   limits.push('Investigação limitada a famílias algorítmicas qualificadas; não equivale a uma descoberta original mundial nem a uma pontuação oficial.');
   if(r.discovery?.metric)limits.push('Métrica: '+r.discovery.metric);
   if(r.discovery?.automatic_admission===false)limits.push('O algoritmo candidato não foi instalado automaticamente.');
   break;
 case 'ALGORITHM_POLICY_REJECTED':answer='Nenhuma política selecionada satisfez a qualificação. A estratégia anterior é preservada.';break;
 case 'INDICATORS_DISCOVERED':answer=typeof r.answer==='string'?r.answer:'Foram localizados indicadores candidatos.';break;
 case 'SOURCE_UNAVAILABLE':answer='A fonte externa não ficou acessível nesta execução.';break;
 case 'NO_SOURCES_FOUND':answer='Não foram encontradas referências nesta consulta.';break;
 case 'CANDIDATE_TESTED':answer='Motor candidato testado: '+r.qualification?.passed+'/'+r.qualification?.total+' verificações aprovadas. A admissão permanente continua dependente de revisão.';break;
 case 'CANDIDATE_REFUTED':answer='O motor candidato falhou pelo menos uma verificação. Não foi admitido.';break;
 case 'CANDIDATE_GENERATED':answer='Foi gerado código candidato; a qualificação e a admissão não estão concluídas.';break;
 case 'UNIQUE_ORDERED_FOUR_BODY_CERTIFIED':{const v=r.discovery||{};answer='Configuração central colinear ordenada de quatro corpos: existência e unicidade demonstradas. Limite racional de erro por coordenada: '+(v.error_radius||'?')+'.';limits.push('A classificação não inclui configurações não colineares.');break;}
 case 'UNIQUE_EXISTENCE_BOUND_TOO_WIDE':answer='Existência e unicidade no modelo colinear ordenado, mas o intervalo calculado não satisfaz a tolerância solicitada.';break;
 case 'UNIQUE_POSITIVE_ROOT_CERTIFIED':{const v=r.discovery||{};answer='Uma única raiz positiva certificada no intervalo '+JSON.stringify(v.interval||[])+' para a configuração colinear ordenada de três corpos.';limits.push('Não é uma classificação de quatro ou mais corpos.');break;}
 case 'SOLVED_UNIQUE':answer='Solução única certificada: '+JSON.stringify(r.detail?.unique_equality_candidate??r.detail?.solutions??null)+'.';break;
 case 'SOLVED_FINITE':answer='Soluções inteiras enumeradas: '+JSON.stringify(r.detail?.solutions??[])+'.';break;
 case 'NO_WITNESS_WITHIN_BOUND':{const v=r.discovery||{};answer='Nenhum paralelepípedo perfeito encontrado no domínio de arestas até '+(v.max_edge??'?')+'. Foram verificados '+(v.primitive_euler_bricks??'?')+' candidatos primitivos com diagonais de face inteiras.';limits.push('Exclusão limitada ao intervalo pesquisado; não demonstra inexistência global.');break;}
 case 'BOUNDED_WITNESSES':answer='Foram encontrados candidatos no domínio finito: '+JSON.stringify(r.discovery?.perfect_cuboids??[])+'.';limits.push('Resultado limitado ao intervalo pesquisado.');break;
 case 'WITNESS_FOUND':answer='Foi encontrada uma solução válida: '+JSON.stringify(r.detail?.witness??r.witness??null)+'.';if(r.detail?.complete!==true)limits.push('Não foi demonstrada a enumeração completa de soluções.');break;
 case 'INVENTORY':answer='Inventário de '+(r.routes?.length||0)+' rotas registadas.';break;
 default:answer='Estado da execução: '+receipt.status+'. Consulte a evidência técnica; não foi inferida uma conclusão adicional.';
 }
 const competitive=Object.values(r.results||{}).filter(x=>x?.origin==='R180_PRIVATE_COMPETITIVE_BRIDGE'&&x.result?.family_choices).map(x=>x.result);
 if(competitive.length){
   answer=competitive.map(x=>'Comparação científica R176/R181: '+(x.baseline?.valid_executions??0)+'/'+(x.baseline?.executions??0)+' execuções de referência válidas e '+(x.trials?.valid_executions??0)+'/'+(x.trials?.executions??0)+' experiências candidatas válidas. Pontuação pública medida: '+(x.public_score??'Não determinada')+'. Pontuação oficial não medida.').join('\n');
   limits.push('Comparação pública de variantes existentes; não constitui descoberta algorítmica geral, generalização independente ou classificação oficial.');
   limits.push('Os resultados não promovem nem submetem automaticamente código competitivo.');
 }
 const frontiers=Object.values(r.results||{}).filter(x=>x?.origin==='I114_PROOF_FRONTIER').map(x=>x.result);
 if(frontiers.length){
   answer=frontiers.map(x=>x.qualification==='INFEASIBLE'?'Fronteira inviável: as rotas fornecidas não cobrem todas as obrigações.':x.complete_coverage===true?'Fronteira de prova: '+x.queries+' investigações, '+x.unique_obligations+' obrigações distintas, custo '+x.cost+' (limite inferior '+x.lower_bound+'). '+(x.qualification==='OPTIMAL_FINITE_MODEL'?'Ótimo demonstrado no modelo fornecido.':'Solução viável; optimalidade ainda não demonstrada.'): 'Fronteira não resolvida.').join('\n');
   limits.push('O cálculo utiliza custos, cenários e coberturas fornecidos no plano. Não adquire dados externos nem prova a suficiência científica fora desse modelo.');
 }
 if(receipt.native_status==='ORIGINAL_SUBMOTOR_INVENTORY_INCOMPLETE')limits.push('Inventário dos submotores originais ainda incompleto.');
 if(r.admission)limits.push('Admissão: '+r.admission);
 if(r.reason)limits.push('Motivo técnico: '+r.reason);
 const sources=[...(Array.isArray(p.sources)?p.sources.map(s=>({name:s.name,url:s.url,scope:(receipt.status==='COMPOSITION_COMPARISON_VERIFIED'?'Dados de referência incorporados: ':'Fonte potencial: ')+(s.scope||'')})):[]),...(Array.isArray(r.discovery?.records)?r.discovery.records.map(s=>({name:s.title,url:s.url,scope:'Metadados bibliográficos; conteúdo não validado'})):[])];
 if(r.dataset&&typeof r.dataset.url==='string')sources.push({name:r.dataset.name,url:r.dataset.url,scope:r.dataset.scope});
 if(Array.isArray(r.coverage?.missing_years)&&r.coverage.missing_years.length)limits.push('Anos sem observações: '+r.coverage.missing_years.join(', '));
 if(Array.isArray(r.series))for(const s of r.series){
   if(s.dataset?.url&&!sources.some(x=>x.url===s.dataset.url))sources.push({name:(s.dataset.name||'Fonte')+' — '+(s.country?.name||''),url:s.dataset.url,scope:s.dataset.scope});
   if(s.coverage?.missing_years?.length)limits.push((s.country?.name||'Série')+' — anos sem observações: '+s.coverage.missing_years.join(', '));
 }
 if(Array.isArray(r.discovery?.providers)){
   for(const p of r.discovery.providers)if(p.url)sources.push({name:p.name,url:p.url,scope:'Consulta bibliográfica: '+p.status});
   limits.push('Referências repetidas por DOI: '+(r.discovery.duplicate_doi_count||0)+'. Estudos independentes verificados: 0. Metadados não validam conclusões.');
 }
 if(r.discovery?.complete_catalogue_scan===false)limits.push('A pesquisa de indicadores abrange apenas '+r.discovery.pages_scanned+' de '+r.discovery.pages_available+' páginas.');
 const secondary=r.cross_source;
 if(secondary?.url)sources.push({name:secondary.name,url:secondary.url,scope:secondary.scope});
 if(secondary?.status==='COMPARED')limits.push('Comparação de fontes: '+secondary.overlap+' anos comuns; diferença absoluta máxima de '+secondary.max_abs_difference+'. Definições e proveniência de origem podem diferir.');
 else if(secondary?.status==='SOURCE_UNAVAILABLE')limits.push('A segunda fonte não estava disponível; a conclusão baseia-se na fonte principal.');
 return {language:['pt','en','es','fr','de','it'].includes(r.language)?r.language:'pt',answer,limits,sources,status:receipt.status,request:job.command||'Inventário',revision:receipt.commit,receiptHash:job.receipt_sha256,jobId:job.id,plan:p,timing:receipt.timing||{},evidence:r};
}
function sourceURL(s){try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}}
function omegaDetails(e,names=[]){
 if(!e||typeof e!=='object')return '';
 const p=e.search?.certificate,t=e.search?.telemetry;
 let out='<h3>Ω∞ — Evidência matemática</h3>';
 if(Array.isArray(e.invariants)){
   out+='<p>Invariantes verificados: '+h(e.invariants.length)+' · grau máximo '+h(e.degree??'?')+'</p><ul>'+e.invariants.map(c=>{
     const terms=Array.isArray(c.terms)?c.terms:[];
     return '<li><code>'+h(terms.map(([exp,a])=>[String(a),...(Array.isArray(exp)?exp.map((k,i)=>k?((names[i]||'x'+i)+(k===1?'':'^'+k)):'').filter(Boolean):[])].join(' · ')).join(' + ').replace(/ \+ -/g,' − '))+'</code> <small>('+h(c.sha256||'')+')</small></li>';
   }).join('')+'</ul>';
 }
 if(e.chart){
   out+='<p>Coordenadas: '+h(e.chart.model?.n??'?')+' → '+h(e.chart.free?.length??'?')+' · '+h(e.certificate_replayed||e.verified?'Certificado verificado':'Verificação não indicada')+'</p>';
 }
 if(p){
   out+='<p><strong>'+h(p.complete&&e.certificate_replayed?'Partição completa e verificada':'Fronteira não concluída')+'</strong></p>';
   if(p.objective!=null)out+='<p>'+h(p.complete&&e.certificate_replayed?'Ótimo certificado':'Melhor objetivo encontrado')+': '+h(p.objective)+' · solução '+h(JSON.stringify(p.witness))+'</p>';
   if(p.complete&&p.count!=null)out+='<p>Contagem exata: '+h(p.count)+'</p>';
   if(t)out+='<dl><dt>Nós processados</dt><dd>'+h(t.processed??'?')+'</dd><dt>Estados completos avaliados</dt><dd>'+h(t.leaf_evaluations??'?')+'</dd><dt>Caixas abertas</dt><dd>'+h(t.open_boxes??'?')+'</dd><dt>Cortes por limite</dt><dd>'+h(t.cuts?.bound??'?')+'</dd><dt>Cortes por contradição</dt><dd>'+h(t.cuts?.contradiction??'?')+'</dd></dl>';
   out+='<p class="small">SHA-256 da partição: '+h(p.sha256||'')+'</p>';
 }
 if(e.coverage)out+='<details><summary>Cobertura e tarefas pendentes</summary><pre>'+h(JSON.stringify(e.coverage,null,2))+'</pre></details>';
 if(e.scientific_scope)out+='<p>'+h(e.scientific_scope)+'</p>';
 if(e.memory_scope)out+='<p>'+h(e.memory_scope)+'</p>';
 return out;
}
function researchDetails(m){
 const r=m.evidence;let out='';
 if(Array.isArray(r.series)&&r.series.length>1)out+=r.series.slice(0,4).map(s=>'<h3>'+h(s.country?.name||'Série')+'</h3>'+seriesChart(s.observations,r.indicator_metadata?.unit||'')).join('');
 else out+=seriesChart(r.observations,r.unit||'');
 if(r.omega)out+=omegaDetails(r.omega.evidence,r.omega.names);
 if(r.semantic){
   const z=r.semantic;
   out+='<h3>Interpretação transversal</h3><p>'+h(z.selection_method==='qualified_local_embedding'?'Recuperação neural local qualificada':'Recuperação lexical local')+' · '+h(z.registered_operations??'?')+' operações registadas · '+h(z.mapped_domains??'?')+' domínios descritos.</p>';
   out+='<p>Hipóteses de interpretação, não respostas demonstradas. Não foi autorizada execução apenas pela semelhança.</p>';
   if(z.candidates?.length)out+='<div class="table-scroll"><table class="index"><thead><tr><th>Domínio candidato</th><th>Capacidade disponível</th><th>Dados necessários</th><th>Fonte potencial</th></tr></thead><tbody>'+z.candidates.map(c=>'<tr><td>'+h(c.domain)+'</td><td>'+h(c.operation||'Sem adaptador qualificado')+'</td><td>'+h((c.required_evidence||[]).join('; '))+'</td><td>'+(sourceURL(c.source_candidate)?'<a href="'+h(sourceURL(c.source_candidate))+'">Consultar fonte potencial</a>':'—')+'</td></tr>').join('')+'</tbody></table></div>';
   else out+='<p>Não foi identificado um domínio suficientemente semelhante.</p>';
   out+='<p>'+h(z.scope||'')+'</p>';
 }
 if(r.semantic_execution){
   const z=r.semantic_execution,v=z.result||{};
   out+='<h3>Execução por contrato de dados</h3><p>Operação: '+h(z.operation||'')+' · Estado: '+h(z.status||'')+'</p>';
   if(v.objective!=null)out+='<p>Objetivo: '+h(v.objective)+' · '+h(z.verification?.verified_feasible?'Atribuição verificada':'Verificação não concluída')+'</p>';
   if(v.comparison_status)out+='<p>Comparação: '+h(v.comparison_status)+'</p>';
   if(Array.isArray(v.pairs))out+='<ul>'+v.pairs.map(p=>'<li>'+h(p.left+' / '+p.right)+': '+h(p.atomic_similarity_percent)+'%</li>').join('')+'</ul>';
   out+='<details><summary>Resultado técnico integral</summary><pre>'+h(JSON.stringify(z,null,2))+'</pre></details>';
 }
 if(Array.isArray(r.composition?.rows)){
   const z=r.composition;
   out+='<h3>Composição molecular e atómica</h3><div class="table-scroll"><table class="index"><thead><tr><th>Planeta</th><th>Gases (% volume nominal)</th><th>Átomos (% dos átomos contabilizados)</th></tr></thead><tbody>'+z.rows.map(x=>'<tr><td>'+h(x.name)+'</td><td>'+h(Object.entries(x.reported_volume_percent||{}).map(([k,v])=>k+' '+v+'%').join(' · '))+'</td><td>'+h(Object.entries(x.atom_percent||{}).map(([k,v])=>k+' '+Number(v).toFixed(3)+'%').join(' · '))+'</td></tr>').join('')+'</tbody></table></div>';
   out+='<h3>Semelhança entre composições atómicas</h3><div class="table-scroll"><table class="index"><thead><tr><th>Par</th><th>Semelhança nominal</th><th>Elementos em comum no modelo</th></tr></thead><tbody>'+(z.pairs||[]).map(x=>'<tr><td>'+h(x.left+' / '+x.right)+'</td><td>'+h(Number(x.atomic_similarity_percent).toFixed(3)+'%')+'</td><td>'+h((x.shared_elements||[]).join(', '))+'</td></tr>').join('')+'</tbody></table></div>';
   out+='<p>'+h(z.method||'')+'</p><p>'+h(z.scope||'')+'</p><p class="small">SHA-256 do cálculo: '+h(z.certificate_sha256||'')+'</p>';
 }
 for(const row of Object.values(r.results||{})){
   const z=row?.result;
   if(row?.origin!=='R180_PRIVATE_COMPETITIVE_BRIDGE'||!z?.family_choices)continue;
   out+='<h3>FrontierOR — comparação executada</h3><div class="table-scroll"><table class="index"><thead><tr><th>Problema</th><th>Versão selecionada</th><th>Decisão</th></tr></thead><tbody>'+Object.entries(z.family_choices).map(([p,c])=>'<tr><td>'+h(p)+'</td><td>'+h(c.selection??'—')+'</td><td>'+h(c.reason??'—')+'</td></tr>').join('')+'</tbody></table></div>';
   const cases=[...(z.baseline?.rows||[]),...(z.trials?.rows||[])];
   out+='<h3>Objetivos medidos por instância</h3><div class="table-scroll"><table class="index"><thead><tr><th>Problema / instância</th><th>Versão</th><th>Objetivo</th><th>Elegível</th><th>Tempo (s)</th></tr></thead><tbody>'+cases.map(c=>'<tr><td>'+h(c.problem+' / '+c.instance)+'</td><td>'+h(c.mode??'—')+'</td><td>'+h(c.objective??'—')+'</td><td>'+h(c.eligible===true?'Sim':'Não')+'</td><td>'+h(c.wall??'—')+'</td></tr>').join('')+'</tbody></table></div>';
   out+='<p>Pontuação pública medida: '+h(z.public_score??'Não determinada')+' · Pontuação oficial: não medida.</p><p>'+h(z.scope??'')+'</p>';
   if(z.evidence_artifact)out+='<p class="small">Artefacto de evidência no workflow privado: '+h(z.evidence_artifact)+'</p>';
 }
 for(const row of Object.values(r.results||{}))if(row?.origin==='OMEGA_R4_CERTIFIED_WORKSPACE')out+=omegaDetails(row.result);
 if(Array.isArray(r.consultation?.tasks)){
   const labels={CERTIFIED:'Certificado',VERIFIED_FEASIBLE:'Solução admissível; ótimo não certificado',UNRESOLVED:'Não resolvido'};
   out+='<h3>Investigação por tarefa</h3>'+r.consultation.tasks.map((t,i)=>{
     const c=t.contract||{},z=t.result||{};
     let details='<p><strong>'+h(labels[z.status]||z.status||'Não resolvido')+'</strong></p>';
     if(z.infeasible)details+='<p>Inviabilidade certificada no modelo.</p>';
     else if(z.objective!=null){details+='<p><strong>Objetivo:</strong> '+h(z.objective)+' · '+h(z.optimality==='proved'?'Ótimo demonstrado':'Ótimo não certificado')+'</p><p>'+h(Object.entries(z.assignment||{}).map(([v,x])=>v+' = '+x).join(', '))+'</p>';}
     if(z.solution&&typeof z.solution==='object'){
       details+='<p><strong>Solução analítica — '+h(z.selected_engine||'')+'</strong></p><ul>'+Object.entries(z.solution).map(([name,terms])=>'<li>'+h(name)+'(t) = '+h(Array.isArray(terms)?(terms.map(term=>{
         const a=String(term.coefficient),k=term.power,r=String(term.rate);
         return [a,k?('t'+(k===1?'':'^'+k)):'',r!=='0'?'exp('+r+'t)':''].filter(Boolean).join(' · ');
       }).join(' + ').replace(/ \+ -/g,' − ')||'0'):'Não disponível')+'</li>').join('')+'</ul>';
     }
     if(Array.isArray(z.experiments))details+='<p>Motores avaliados: '+h(z.experiments.map(e=>e.engine+' — '+(e.verified?'verificado':'não verificado')).join('; '))+'</p>';
     if(z.reason)details+='<p>Bloqueio: '+h(z.reason)+'</p>';
     if(z.scope)details+='<p>'+h(z.scope)+'</p>';
     return '<section><h4>Tarefa '+(i+1)+'</h4><p>'+h(c.source||'')+'</p>'+details+'<details><summary>Contrato e evidência técnica</summary><pre>'+h(JSON.stringify(t,null,2))+'</pre></details></section>';
   }).join('');
 }
 if(r.mission&&Array.isArray(r.plan?.clauses)){
   const mission=r.mission,p=r.plan;
   out+='<h3>Contrato científico</h3><p>Meta: '+h(p.target_score??'Não definida')+' · Referência reportada: '+h(p.reported_baseline_score??'Não fornecida')+' · Revisão: '+h(p.baseline_revision??'Não fornecida')+'</p><p>Obrigações preservadas: '+h(p.coverage?.clauses_preserved??p.clauses.length)+' · Sem classificação: '+h(p.coverage?.unmapped??'?')+'</p><details><summary>Consultar todas as cláusulas</summary><ol>'+p.clauses.map(c=>'<li>'+h(c.text)+' <small>('+h(c.section)+')</small></li>').join('')+'</ol></details>';
   out+='<h3>Experiências realmente executadas</h3>';
   const cases=Object.entries(mission.experiments||{});
   const handoff=mission.scientific_handoff;
   if(handoff&&typeof handoff==='object'){
     const ops=Array.isArray(handoff.capabilities_used)?handoff.capabilities_used:[];
     out+='<p>Experiências executadas: <strong>'+h(handoff.executed_experiments??0)+'</strong> · Casos verificados: <strong>'+h(handoff.verified_cases??0)+'</strong> · Operadores mobilizados: '+h(ops.length)+'</p>';
     if(ops.length)out+='<details><summary>Operadores efetivamente mobilizados</summary><ul>'+ops.map(op=>'<li>'+h(op)+'</li>').join('')+'</ul></details>';
     if(handoff.cross_trial_verified_handoffs!=null)out+='<p>Transferências entre experiências verificadas: '+h(handoff.cross_trial_verified_handoffs)+'</p>';
     if(handoff.limits)out+='<p>Orçamento por instância: '+h(handoff.limits.seconds_per_instance??'?')+' s · Orçamento total: '+h(handoff.limits.total_seconds??'?')+' s · CPU: '+h(handoff.limits.vcpus??'?')+' · Memória: '+h(handoff.limits.memory_gb??'?')+' GiB (limite por amostragem).</p>';
     const rows=cases.flatMap(([family,x])=>Array.isArray(x?.cases)?x.cases.map(c=>({name:family+' / '+(c.instance||''),structure:c.structure,objective:c.verified===true?c.objective:null,verified:c.verified===true,proof:c.verified===true&&Array.isArray(c.trials)&&c.trials.some(t=>t.best_sha256===c.selected_witness_sha256&&t.proof_replayed===true&&t.eligible===true),seconds:c.elapsed_seconds,attempts:Array.isArray(c.trials)?c.trials.flatMap(t=>Array.isArray(t.events)?t.events.filter(e=>e.execution&&typeof e.execution==='object'):[]):[]})):[{name:family,structure:x?.family,objective:x?.result?.objective,verified:['CERTIFIED','VERIFIED_FEASIBLE'].includes(x?.status),proof:x?.status==='CERTIFIED',seconds:Number.isFinite(x?.elapsed_ns)?x.elapsed_ns/1e9:null,attempts:[]}]);
     if(rows.length)out+='<div class="table-scroll"><table class="index"><thead><tr><th>Problema / instância</th><th>Estrutura</th><th>Objetivo</th><th>Verificação</th><th>Tempo (s)</th><th>Experiências</th></tr></thead><tbody>'+rows.map(c=>'<tr><td>'+h(c.name)+'</td><td>'+h(c.structure??'Não indicada')+'</td><td>'+h(c.verified?c.objective??'Ver evidência':'Não determinado')+'</td><td>'+h(c.proof?'Certificação reportada':c.verified?'Solução verificada — ótimo não demonstrado':'Não verificado')+'</td><td>'+h(Number.isFinite(c.seconds)?c.seconds.toFixed(3):'—')+'</td><td>'+h(c.attempts.length||'Ver recibo')+'</td></tr>').join('')+'</tbody></table></div>';
     else out+='<p>Não existem experiências executadas com recibo.</p>';
     if(handoff.new_solver_discovery===false)out+='<p>Não foi demonstrada a génese de um novo solver.</p>';
     if(handoff.generalization==='NOT_TESTED')out+='<p>Generalização nesta missão: não testada.</p>';
   }else out+=cases.length?'<div class="table-scroll"><table class="index"><thead><tr><th>Modelo arquivado</th><th>Variáveis</th><th>Objetivo</th><th>Verificação</th></tr></thead><tbody>'+cases.map(([name,x])=>'<tr><td>'+h(name)+'</td><td>'+h(x.variables_before??'?')+' → '+h(x.variables_after??'?')+'</td><td>'+h(x.objective??'Não determinado')+'</td><td>'+h(x.status)+' · '+h(x.optimality??'Não certificado')+'</td></tr>').join('')+'</tbody></table></div>':'<p>Não existem experiências executadas.</p>';
   out+='<h3>Bloqueios de execução</h3><ul>'+((mission.blockers||[]).map(b=>'<li>'+h(b.problem||b.requirement||'Tarefa')+' — '+h(b.reason)+'</li>').join(''))+'</ul>';
   out+='<p><strong>Pontuação oficial:</strong> '+h(mission.official_score??'Não medida')+'</p>';
 }
 if(r.plan?.intent==='OPEN_ALGORITHM_MISSION'&&r.discovery?.heldout){const d=r.discovery;out+='<h3>Experiência algorítmica</h3><dl><dt>Variantes avaliadas</dt><dd>'+h(d.candidates)+'</dd><dt>Casos reservados</dt><dd>'+h(d.heldout.checked)+'</dd><dt>Falhas</dt><dd>'+h(d.heldout.failures.length)+'</dd><dt>Custo de referência</dt><dd>'+h(d.baseline_heldout.work)+'</dd><dt>Custo candidato</dt><dd>'+h(d.heldout.work)+'</dd><dt>Redução do custo lógico</dt><dd>'+h(d.work_reduction_pct)+'%</dd></dl><h3>Algoritmo candidato</h3><ol>'+d.algorithm.map(a=>'<li>'+h(a)+'</li>').join('')+'</ol>';}
 if(Array.isArray(r.discovery?.matches))out+='<h3>Indicadores candidatos</h3><ul>'+r.discovery.matches.slice(0,50).map(s=>'<li><code>'+h(s.code)+'</code> — '+h(s.name)+'</li>').join('')+'</ul>';
 return out;
}
export function readerHTML(m){
 return '<section aria-label="Resposta ao leitor"><h2>Resposta ao leitor</h2><p lang="'+h(m.language||'pt')+'">'+h(m.answer).replace(/\n/g,'<br>')+'</p>'+researchDetails(m)+'<h3>Fontes</h3>'+(m.sources.length?'<ul>'+m.sources.map(s=>{const u=sourceURL(s.url);return '<li>'+(u?'<a rel="noopener noreferrer" href="'+h(u)+'">'+h(s.name||u)+'</a>':h(s.name||'Fonte'))+' — '+h(s.scope||'')+'</li>';}).join('')+'</ul>':'<p>Não foram obtidas fontes externas nesta execução.</p>')+'<h3>Limitações</h3>'+ (m.limits.length?'<ul>'+m.limits.map(s=>'<li>'+h(s)+'</li>').join('')+'</ul>':'<p>Consultar a evidência técnica para o âmbito exato.</p>')+'</section>';
}
export function reportHTML(m){
 return '<!doctype html><html lang="pt"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>DECREIA — Relatório científico</title><style>body{font:15px/1.6 system-ui,sans-serif;max-width:850px;margin:48px auto;padding:0 24px;color:#172321}h1,h2,h3{line-height:1.2}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;background:#f3f5f4;padding:16px}a{color:#145c4d}small{overflow-wrap:anywhere}@media print{body{margin:0;padding:0}pre{background:none}}</style><main><p>DECREIA / TITAN · DOCUMENTAÇÃO DE EXECUÇÃO</p><h1>Relatório científico</h1><p><strong>Pedido:</strong> '+h(m.request)+'</p><p><strong>Estado:</strong> '+h(m.status)+'</p>'+readerHTML(m)+'<h2>Plano e metodologia registados</h2><pre>'+h(JSON.stringify(m.plan,null,2))+'</pre><h2>Telemetria (ns)</h2><pre>'+h(JSON.stringify(m.timing,null,2))+'</pre><h2>Evidência técnica</h2><pre>'+h(JSON.stringify(m.evidence,null,2))+'</pre><h2>Rastreabilidade</h2><small>Ordem: '+h(m.jobId)+'<br>Revisão: '+h(m.revision)+'<br>SHA-256 do recibo: '+h(m.receiptHash)+'</small></main></html>';
}
export function reportText(m){
 return ['DECREIA / TITAN — RELATÓRIO CIENTÍFICO','Pedido: '+m.request,'Estado: '+m.status,'RESPOSTA AO LEITOR',m.answer,'FONTES',...m.sources.map(s=>[s.name,s.url,s.scope].join(' — ')),'LIMITAÇÕES',...m.limits,'PLANO E METODOLOGIA',JSON.stringify(m.plan,null,2),'TELEMETRIA (ns)',JSON.stringify(m.timing,null,2),'EVIDÊNCIA',JSON.stringify(m.evidence,null,2),'Ordem: '+m.jobId,'Revisão: '+m.revision,'SHA-256 do recibo: '+m.receiptHash].join('\n\n');
}

// Read complete bounded JSON documents. Never execute attached code, or transmit
// their original bytes or untrusted strings to a scientific worker.
// Imported receipts are evidence supplied by the user, not independently verified.
import {randomUUID} from 'node:crypto';
import {escapeHTML as h} from './security.mjs';
import {hash,normalizeOrder,detectMode} from './decreia-bridge.mjs';
import {listFiles,readFile} from './decreia-intake.mjs';
import {admitUploadedPlan} from './decreia-plan-admission.mjs';
const PROBLEMS=['Hoffman','Barnhart','Fischetti','Bodur','Cordeau','Nagy'];
const LIMIT=1024*1024;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const count=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const clip=(x,n=160)=>typeof x==='string'?x.slice(0,n):null;
const known=x=>typeof x==='string'?PROBLEMS.find(p=>p.toLowerCase()===x.toLowerCase()||x.toLowerCase().startsWith(p.toLowerCase())&&/^\d{4}$/.test(x.slice(p.length))):undefined;
function profile(root){
 let nodes=0,depth=0,strings=0,numbers=0,arrays=0,objects=0;const stack=[[root,0]];
 while(stack.length){const [x,d]=stack.pop();if(++nodes>100000||d>64)throw Error('JSON_COMPLEXITY_LIMIT');depth=Math.max(depth,d);
  if(Array.isArray(x)){arrays++;for(const a of x)stack.push([a,d+1]);}
  else if(obj(x)){objects++;for(const a of Object.values(x))stack.push([a,d+1]);}
  else if(typeof x==='string')strings++;else if(typeof x==='number')numbers++;
 }
 return {nodes,depth,strings,numbers,arrays,objects};
}
function normalizedRows(xs){
 if(!Array.isArray(xs)||xs.length>100)return [];
 return xs.filter(x=>obj(x)&&known(x.problem)&&typeof x.instance==='string').map(x=>({
  problem:known(x.problem),instance:clip(x.instance),revision:clip(x.mode??x.candidate),objective:finite(x.objective)?x.objective:null,
  feasible:typeof x.feasible==='boolean'?x.feasible:null,eligible:typeof x.eligible==='boolean'?x.eligible:null,wall_seconds:finite(x.wall)?x.wall:null,stop_reason:clip(x.stop_reason),error:clip(x.error)
 }));
}
function scientific(root){
 if(!obj(root))return null;
 const receipt=obj(root.result)&&typeof root.job_id==='string'&&typeof root.commit==='string';
 const r=receipt?root.result:root;
 // Read an inventory as historical reported evidence, not proof of today's
 // registry or qualification. Never interpret route names as executable input.
 if(Array.isArray(r.routes)){
  const routes=r.routes.filter(x=>obj(x)&&typeof x.id==='string'&&typeof x.target==='string');
  if(routes.length===r.routes.length&&routes.length<=500){
   const grouped=new Map();
   for(const x of routes){const k=clip(x.target,100);grouped.set(k,(grouped.get(k)||0)+1);}
   return {kind:'decreia_inventory',source_revision:receipt?clip(root.commit):null,source_status:receipt?clip(root.status):clip(r.status),
     inventory:{routes:routes.length,engines:[...grouped].map(([name,n])=>({name,count:n})),operations:routes.map(x=>({id:clip(x.id),target:clip(x.target)}))},
     scope:'Inventário histórico declarado no ficheiro. Não confirma a versão atual nem a qualificação de todos os motores.'};
  }
 }
 const candidates=[r,r.structured,r.mission];
 if(obj(r.results))for(const x of Object.values(r.results).slice(0,12))if(obj(x?.result))candidates.push(x.result);
 for(const x of candidates){
  if(!obj(x))continue;
  const battery=Array.isArray(x.rows)&&['r176','r177','r181'].includes(x.candidate)&&typeof x.profile==='string';
  const challenge=obj(x.baseline)&&obj(x.trials)&&obj(x.family_choices)&&Array.isArray(x.selected_public_rows);
  const mission=obj(r.plan)&&r.plan.intent==='FRONTIER_RESEARCH_MISSION'&&x===r.mission;
  if(!battery&&!challenge&&!mission)continue;
  const rows=challenge?normalizedRows(x.selected_public_rows):battery?normalizedRows(x.rows):[];
  const observations=challenge?[...normalizedRows(x.baseline.rows),...normalizedRows(x.trials.rows)]:rows;
  const named=mission?(Array.isArray(r.plan.requested_problems)?r.plan.requested_problems.map(known).filter(Boolean):[]):observations.map(z=>z.problem);
  const problems=PROBLEMS.filter(p=>named.includes(p));
  if(!problems.length)continue;
  const missing=PROBLEMS.filter(p=>!problems.includes(p));
  return {kind:challenge?'frontier_challenge':battery?'frontier_battery':'frontier_mission',problems,missing,
    source_revision:receipt?clip(root.commit):null,source_status:receipt?clip(root.status):clip(x.status),
    public_score:finite(x.public_score)?x.public_score:null,official_score_reported:finite(x.official_score)?x.official_score:null,
    valid_executions:count(x.valid_executions),executions:count(x.executions),rows,observations,
    family_choices:challenge?PROBLEMS.filter(p=>obj(x.family_choices[p])).map(p=>({problem:p,selection:clip(x.family_choices[p].selection),reason:clip(x.family_choices[p].reason)})):[],
    findings:PROBLEMS.map(p=>{const a=observations.filter(z=>z.problem===p);return {problem:p,records:a.length,ineligible:a.filter(z=>z.eligible===false).length,unverified:a.filter(z=>z.eligible!==true).length,objectives:a.filter(z=>z.eligible===true&&z.objective!==null).length};}),
    scope:'Dados declarados pelo ficheiro, não revalidados por este leitor. Uma nova comparação usa os solvers e verificadores instalados, não o código do anexo.'};
 }
 return receipt?{kind:'decreia_receipt',source_revision:clip(root.commit),source_status:clip(root.status),scope:'Recibo reconhecido, mas sem adaptador científico de execução para este conteúdo.'}:null;
}
// A document inventory is not a mathematical proof. Report actual array
// members and fields without interpreting arbitrary values as commands.
function arrayInventory(root){
 if(!Array.isArray(root))return null;
 const shape=x=>x===null?'null':Array.isArray(x)?'array':typeof x;
 return {items:root.length,listed:Math.min(root.length,100),
  members:root.slice(0,100).map((x,i)=>({index:i+1,type:shape(x),
   fields:obj(x)?Object.entries(x).slice(0,40).map(([name,value])=>({name:clip(name,100),type:shape(value),size:Array.isArray(value)?value.length:obj(value)?Object.keys(value).length:null})):[],
   size:Array.isArray(x)?x.length:obj(x)?Object.keys(x).length:null}))};
}
export function analyzeJson(data,metadata){
 if(!Buffer.isBuffer(data)||data.length>LIMIT)throw Error('JSON_SIZE_LIMIT');
 if(hash(data)!==metadata.sha256)throw Error('ATTACHMENT_HASH_MISMATCH');
 const text=new TextDecoder('utf-8',{fatal:true}).decode(data);
 const root=JSON.parse(text),stats=profile(root),evidence=scientific(root),array_inventory=arrayInventory(root),admitted=data.length<=12000?admitUploadedPlan(root):null;
 return {filename:metadata.filename,sha256:metadata.sha256,bytes:data.length,stats,array_inventory,admitted_plan:admitted,keys:obj(root)?Object.keys(root).slice(0,50).map(x=>clip(x)):[],evidence,
  status:admitted?'SCIENTIFIC_PLAN_ADMITTED':evidence?'SCIENTIFIC_CONTEXT_RECOGNIZED':'JSON_READ_NO_EXECUTION_ADAPTER'};
}
export async function analyzeAttached(query,job,scope){
 const files=await listFiles(query,job.id,scope),reports=[];let total=0;
 for(const {ordinal,metadata:m} of files){
  if(m.kind!=='JSON'||m.bytes>LIMIT||total+m.bytes>LIMIT){reports.push({filename:m.filename,sha256:m.sha256,status:'ADAPTER_OR_SIZE_LIMIT'});continue;}
  total+=m.bytes;
  try{const row=await readFile(query,job.id,ordinal,scope);if(!row)throw Error('FILE_UNAVAILABLE');reports.push(analyzeJson(row.payload,m));}
  catch(e){reports.push({filename:m.filename,sha256:m.sha256,status:'READ_REJECTED',reason:clip(e.message)});}
 }
 const supported=reports.filter(x=>x.evidence?.kind?.startsWith('frontier_'));
 // Only a fixed server-authored plan, never trust instructions inside a receipt.
 // All six families: actual R176/R181 comparison. Existing R181 only changes
 // Bodur and Nagy; no claim that all six get novel algorithms.
 const inventory=typeof job.command==='string'&&detectMode(job.command)==='inventory';
 const plan=!inventory&&supported.length?[{id:'frontier_review',op:'knowledge_frontier_challenge',args:{profile:'full',seconds:60,parallelism:2},deps:[]}]:null;
 const uploaded=reports.filter(r=>r.admitted_plan);
 const uploaded_plan=uploaded.length===1?uploaded[0]:null;
 const inventory_available=inventory||(!String(job.command??'').trim()&&!plan&&!uploaded_plan);
 return {reports,plan,inventory,inventory_available,uploaded_plan,source_hashes:inventory?reports.map(x=>x.sha256):supported.map(x=>x.sha256),scope:'Leitura integral dos JSON suportados, até 1 MiB no total. Não é uma certificação dos resultados importados.'};
}
export function analysisView(job,a,token,child){
 if(!a.reports.length&&!child&&!a.inventory_available)return '';
 const body=a.reports.map(r=>{
  const e=r.evidence;
  let out='<article><h3>'+h(r.filename)+'</h3><p>'+h(r.stats?'JSON lido integralmente: '+r.bytes+' bytes, '+r.stats.nodes+' valores.':r.status==='READ_REJECTED'?'Leitura rejeitada: '+r.reason:'Adaptador ou limite de leitura pendente.')+'</p>';
  if(r.keys?.length)out+='<details><summary>Campos do documento</summary><p>'+h(r.keys.join(', '))+'</p></details>';
  if(r.array_inventory){
   const z=r.array_inventory;
   out+='<p>Inventário estrutural: '+h(z.items)+' elementos na lista JSON. Não constitui verificação científica.</p><details><summary>Estrutura de cada elemento ('+h(z.listed)+' de '+h(z.items)+')</summary><table class="index"><thead><tr><th>Elemento</th><th>Tipo</th><th>Campos e tipos</th></tr></thead><tbody>'+z.members.map(m=>'<tr><td>'+h(m.index)+'</td><td>'+h(m.type)+'</td><td>'+h(m.fields.map(f=>f.name+' : '+f.type+(f.size===null?'':' ('+f.size+')')).join('; ')|| (m.size===null?'—':String(m.size)+' elementos'))+'</td></tr>').join('')+'</tbody></table></details>';
  }
  if(r.admitted_plan){
   const z=r.admitted_plan;
   out+='<p><strong>Plano científico admitido: '+h(z.tasks.length)+' operações, orçamento numérico declarado de '+h(z.seconds)+' segundos de solver'+(z.research_operations?' · '+h(z.research_operations)+' operação de investigação com orçamento próprio':'')+'.</strong></p><table class="index"><thead><tr><th>Tarefa</th><th>Operação</th><th>Variáveis</th><th>Restrições</th></tr></thead><tbody>'+z.tasks.map(t=>'<tr><td>'+h(t.id)+'</td><td>'+h(t.op)+'</td><td>'+h(t.variables??'—')+'</td><td>'+h(t.rows??'—')+'</td></tr>').join('')+'</tbody></table><p>'+h(z.scope)+'</p>';
  }
  if(e){
   out+='<p>Revisão declarada: '+h(e.source_revision??'Não indicada')+' · Estado declarado: '+h(e.source_status??'Não indicado')+'</p><p>'+h(e.scope)+'</p>';
   if(e.inventory){
    out+='<p>Operações declaradas no inventário anexado: '+h(e.inventory.routes)+'</p><ul>'+e.inventory.engines.map(x=>'<li>'+h(x.name)+': '+h(x.count)+'</li>').join('')+'</ul><details><summary>Operações declaradas no ficheiro</summary><ul>'+e.inventory.operations.map(x=>'<li>'+h(x.id)+' — '+h(x.target)+'</li>').join('')+'</ul></details>';
   }
   if(e.problems){
    out+='<p>Problemas identificados: '+h(e.problems.join(', '))+'</p><p>Classificação pública declarada: '+h(e.public_score??'Não indicada')+' · Classificação oficial declarada: '+h(e.official_score_reported??'Não indicada')+'</p>';
    out+='<div class="table-scroll"><table class="index"><thead><tr><th>Problema</th><th>Registos</th><th>Não elegíveis</th><th>Objetivos declarados elegíveis</th></tr></thead><tbody>'+e.findings.map(x=>'<tr><td>'+h(x.problem)+'</td><td>'+h(x.records)+'</td><td>'+h(x.ineligible)+'</td><td>'+h(x.objectives)+'</td></tr>').join('')+'</tbody></table></div>';
    if(e.observations.length)out+='<details><summary>Resultados por instância</summary><div class="table-scroll"><table class="index"><thead><tr><th>Problema / instância</th><th>Versão</th><th>Objetivo declarado</th><th>Elegibilidade declarada</th><th>Tempo (s)</th></tr></thead><tbody>'+e.observations.map(x=>'<tr><td>'+h(x.problem+' / '+x.instance)+'</td><td>'+h(x.revision??'—')+'</td><td>'+h(x.objective??'—')+'</td><td>'+h(x.eligible===true?'Sim':x.eligible===false?'Não':'Desconhecida')+'</td><td>'+h(x.wall_seconds??'—')+'</td></tr>').join('')+'</tbody></table></div></details>';
   }
  }else if(r.stats&&!r.admitted_plan)out+='<p>Conteúdo lido, mas não existe ainda um adaptador científico para esta estrutura. Nenhum cálculo foi realizado.</p>';
  return out+'</article>';
 }).join('');
 const children=Array.isArray(child)?child:child?[child]:[];
 const planChild=children.find(c=>c.adapter==='uploaded_plan');
 const ordinary=children.find(c=>c.adapter!=='uploaded_plan');
 const uploadAction=a.uploaded_plan?(planChild?'<p><a class="btn" href="/decreia/pedidos/'+h(planChild.id)+'">Consultar execução do plano anexado</a> · '+h(planChild.status)+'</p>':'<p>Ao executar, o plano matemático validado será enviado ao motor científico privado. Não serão enviados outros anexos. O resultado depende da execução e dos verificadores.</p><form method="post" action="/decreia/pedidos/'+h(job.id)+'/analisar"><input type="hidden" name="action" value="uploaded_plan">'+token+'<button class="btn" type="submit">Executar plano científico anexado</button></form>'):'';
 child=ordinary;
 const next=child?'<p><a class="btn" href="/decreia/pedidos/'+h(child.id)+'">Consultar execução científica associada</a> · '+h(child.status)+'</p>':a.inventory_available?'<p>O pedido de inventário consulta o motor atual independentemente do anexo. Os ficheiros permanecem privados e não são enviados.</p><form method="post" action="/decreia/pedidos/'+h(job.id)+'/analisar"><input type="hidden" name="action" value="inventory">'+token+'<button class="btn" type="submit">Consultar inventário atual do DECREIA</button></form>':a.plan?'<p>Experiência disponível: comparar R176 e R181 nos seis problemas públicos, com 60 segundos por solver e verificadores existentes. R181 contém variantes para Bodur e Nagy; não inventa automaticamente algoritmos para todos os problemas. O anexo original não é enviado. Esta experiência não prova uma melhoria antes de ser executada.</p><form method="post" action="/decreia/pedidos/'+h(job.id)+'/analisar"><input type="hidden" name="action" value="frontier_comparison">'+token+'<button class="btn" type="submit">Executar comparação científica FrontierOR</button></form>':'<p>Não existe um plano de execução qualificado para estes anexos.</p>';
 return '<section><h2>Análise do conteúdo e execução científica</h2><p>'+h(a.scope)+'</p>'+body+uploadAction+(a.uploaded_plan&&!child&&!a.inventory_available&&!a.plan?'':next)+'</section>';
}
export async function createDerivedOrder(pool,id,scope,action='frontier_comparison'){
 const db=await pool.connect();const query=(q,p)=>db.query(q,p);
 try{
  await query('BEGIN');
  const j=(await query("SELECT * FROM nm_decreia_jobs WHERE id=$1 AND attachment_scope IS NOT NULL AND ($2='owner' OR attachment_scope=$2) FOR UPDATE",[id,scope])).rows[0];
  if(!j){await query('ROLLBACK');return null;}
  const explicitInventory=detectMode(j.command)==='inventory',empty=!j.command.trim(),inventory=action==='inventory';
  const uploaded=action==='uploaded_plan';
  if(!uploaded&&((inventory&&!explicitInventory&&!empty)||(!inventory&&(explicitInventory||action!=='frontier_comparison')))){await query('ROLLBACK');return {unsupported:true};}
  const existing=(await query('SELECT * FROM nm_decreia_jobs WHERE attachment_parent_id=$1 AND attachment_context->>\'adapter\'=$2',[id,action])).rows[0];
  if(existing){await query('COMMIT');return {created:false,job:existing};}
  // Inventory is independent of parsing: even a malformed/non-JSON file
  // cannot block it. Record source hashes for linkage, never send bytes.
  const a=inventory?{source_hashes:(await listFiles(query,id,scope)).map(x=>x.metadata.sha256)}:await analyzeAttached(query,j,scope);
  let order;
  if(uploaded){
   if(!a.uploaded_plan){await query('ROLLBACK');return {unsupported:true};}
   const files=await listFiles(query,id,scope),matches=files.filter(x=>x.metadata.sha256===a.uploaded_plan.sha256);
   if(matches.length!==1){await query('ROLLBACK');return {unsupported:true};}
   const row=await readFile(query,id,matches[0].ordinal,scope);
   if(!row||!analyzeJson(row.payload,matches[0].metadata).admitted_plan){await query('ROLLBACK');return {unsupported:true};}
   const command=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(row.payload);
   order=normalizeOrder('plan',command);
   if(order.digest!==a.uploaded_plan.sha256){await query('ROLLBACK');return {unsupported:true};}
   a.source_hashes=[a.uploaded_plan.sha256];
  }else if(inventory)order=normalizeOrder('inventory','');
  else if(a.plan)order=normalizeOrder('plan',JSON.stringify(a.plan));
  else{await query('ROLLBACK');return {unsupported:true};}
  const child=randomUUID();
  const r=await query("INSERT INTO nm_decreia_jobs(id,mode,command,request_sha256,status,attachment_scope,attachment_parent_id,attachment_context) VALUES($1,$2,$3,$4,'RECEIVED',$5,$6,$7) RETURNING *",[child,order.mode,order.command,order.digest,j.attachment_scope,id,JSON.stringify({source_hashes:a.source_hashes,adapter:action,original_request_preserved_at:id})]);
  await query('COMMIT');return {created:true,job:r.rows[0]};
 }catch(e){await query('ROLLBACK');throw e;}finally{db.release();}
}

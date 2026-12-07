// Narrow admission of numerical DAGs; no arbitrary operations or code.
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,ks)=>object(x)&&Object.keys(x).sort().join(',')===ks;
const rat=x=>(typeof x==='string'||Number.isSafeInteger(x))&&/^-?\d{1,12}(?:\/[1-9]\d{0,11})?$/.test(String(x));
function model(m){
 if(!keys(m,'cost,offset,rows,schema,variables')||m.schema!=='mathir.binary-rational.v1'||!Array.isArray(m.variables)||m.variables.length<1||m.variables.length>400||!m.variables.every(v=>typeof v==='string'&&/^[a-zA-Z][a-zA-Z0-9_]{0,59}$/.test(v)))return false;
 const vs=new Set(m.variables);if(vs.size!==m.variables.length)return false;
 const terms=t=>Array.isArray(t)&&t.length<=vs.size&&t.every(p=>Array.isArray(p)&&p.length===2&&vs.has(p[0])&&rat(p[1]))&&new Set(t.map(p=>p[0])).size===t.length;
 return Array.isArray(m.rows)&&m.rows.length<=2000&&m.rows.every(r=>Array.isArray(r)&&r.length===3&&terms(r[0])&&['<=','='].includes(r[1])&&rat(r[2]))&&m.rows.reduce((a,r)=>a+r[0].length,0)<=20000&&terms(m.cost)&&rat(m.offset);
}
export function admitUploadedPlan(root){
 if(!Array.isArray(root)||root.length<1||root.length>12)return null;
 const seen=new Set(),tasks=[];let seconds=0,batteries=0;
 for(const n of root){
  if(!keys(n,'args,deps,id,op')||typeof n.id!=='string'||!/^[a-zA-Z0-9_-]{1,60}$/.test(n.id)||seen.has(n.id)||!Array.isArray(n.deps)||new Set(n.deps).size!==n.deps.length||!n.deps.every(d=>typeof d==='string'&&seen.has(d))||!object(n.args))return null;
  const a=n.args;
  if(['knowledge_frontier_inventory','knowledge_semantic_catalog'].includes(n.op)){
   if(!keys(a,''))return null;
  }else if(n.op==='knowledge_frontier_challenge'){
   if(++batteries>1||!keys(a,'parallelism,profile,seconds')||a.profile!=='full'||a.seconds!==60||![1,2].includes(a.parallelism))return null;
  }else if(['knowledge_r175_optimize','knowledge_r174_optimize'].includes(n.op)){
   const r174=n.op==='knowledge_r174_optimize';
   if(!Object.keys(a).every(k=>(r174?['model','seconds','query','policy']:['model','seconds']).includes(k))||!model(a.model)||typeof a.seconds!=='number'||!Number.isFinite(a.seconds)||a.seconds<.1||a.seconds>60)return null;
   if(r174&&('query'in a&&!['optimum','count_and_optimum'].includes(a.query)||'policy'in a&&!['auto','compiler','milp'].includes(a.policy)))return null;
   seconds+=a.seconds;
  }else return null;
  seen.add(n.id);tasks.push({id:n.id,op:n.op,dependencies:n.deps,variables:a.model?.variables.length??null,rows:a.model?.rows.length??null,seconds:a.seconds??null,benchmark:n.op==='knowledge_frontier_challenge'?'full public comparison; 60 seconds per solver instance':null});
 }
 if(seconds>120||Buffer.byteLength(JSON.stringify(root),'utf8')>12000)return null;
 return {tasks,seconds,scope:'Plano numérico admitido para execução; não é prova de ótimo, equivalência das ramificações nem resultado verificado. '+(batteries?'Bateria pública adicional: até 14 execuções de solver, 60 segundos por instância; o orçamento numérico acima não inclui a bateria.':'')};
}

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

// Explicit, bounded GENESIS data contract. Never accepts executable source,
// filesystem paths, remote URLs, arbitrary operation names or task references.
const ident=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(x);
const number=x=>typeof x==='number'&&Number.isFinite(x);
const int=x=>Number.isSafeInteger(x);
const sorts=new Set(['int','real','bool']);
const names=x=>object(x)&&Object.keys(x).length<=128&&Object.entries(x).every(([k,v])=>ident(k)&&sorts.has(v));
function ast(x,env,depth=0){
 if(depth>32)return false;
 if(typeof x==='boolean'||int(x))return true;
 if(!object(x))return false;
 if(keys(x,'var'))return typeof x.var==='string'&&env.has(x.var);
 if(keys(x,'rat'))return typeof x.rat==='string'&&/^-?\d{1,40}(?:\/\d{1,40}|\.\d{1,40})?$/.test(x.rat)&&!(/\/0+$/.test(x.rat));
 if(keys(x,'bind,body,op')){
  if(!['forall','exists'].includes(x.op)||!names(x.bind)||!Object.keys(x.bind).length||Object.keys(x.bind).some(k=>env.has(k)))return false;
  return ast(x.body,new Set([...env,...Object.keys(x.bind)]),depth+1);
 }
 if(!keys(x,'args,op')||!Array.isArray(x.args))return false;
 const n=x.args.length,op=x.op;
 if(!(['and','or'].includes(op)&&n>=1&&n<=128||['not','neg'].includes(op)&&n===1||op==='ite'&&n===3||['+','-','*','=','!=','<','<=','>','>=','implies'].includes(op)&&n===2))return false;
 return x.args.every(v=>ast(v,env,depth+1));
}
function formal(s,kind){
 if(!object(s)||!Object.keys(s).every(k=>['variables','assumptions','timeout_ms',...(kind==='optimize'?['goals']:kind==='formal'?['claim']:[])].includes(k)))return false;
 if(!names(s.variables??{}))return false;
 const env=new Set(Object.keys(s.variables??{})),a=s.assumptions??[];
 if(!Array.isArray(a)||a.length>256||!a.every(v=>ast(v,env)))return false;
 if('timeout_ms'in s&&(!int(s.timeout_ms)||s.timeout_ms<1||s.timeout_ms>60000))return false;
 if(kind==='formal')return 'claim'in s&&ast(s.claim,env);
 if(kind==='optimize')return Array.isArray(s.goals)&&s.goals.length>=1&&s.goals.length<=8&&s.goals.every(g=>keys(g,'expr,sense')&&['min','max'].includes(g.sense)&&ast(g.expr,env));
 return true;
}
function boundedModel(m){return model(m)&&m.variables.length<=16&&m.rows.length<=200;}
function observations(rows,inputs,target){
 if(!Array.isArray(inputs)||inputs.length<1||inputs.length>32||!inputs.every(ident)||!ident(target)||new Set([...inputs,target]).size!==inputs.length+1)return false;
 return Array.isArray(rows)&&rows.length>=30&&rows.length<=5000&&rows.every(r=>Array.isArray(r)&&r.length===inputs.length+1&&r.every(number));
}
function config(c){
 if(!object(c))return false;
 const ranges={seed:[0,2147483647],iterations:[1,1000],populations:[1,64],population_size:[5,500],cycles:[1,1000],maxsize:[5,64],maxdepth:[2,20]};
 const decimals={parsimony:[0,1],timeout_seconds:[1,120],validation_fraction:[.1,.5],holdout_fraction:[.1,.5],maximum_nrmse:[.000000001,1]};
 return Object.entries(c).every(([k,v])=>Object.hasOwn(ranges,k)?int(v)&&v>=ranges[k][0]&&v<=ranges[k][1]:Object.hasOwn(decimals,k)?number(v)&&v>=decimals[k][0]&&v<=decimals[k][1]:k==='loss'?['mse','mae','huber','relative'].includes(v):k==='jax_export'&&typeof v==='boolean')&&(c.validation_fraction??.2)+(c.holdout_fraction??.2)<=.6;
}
function genesis(a){
 const m=a.mode,extra={inventory:[],grounded:['request'],binary:['model'],formal:['spec'],optimize:['spec'],regression:['observations','inputs','target','config','spec'],observations:['model','observations','target','spec','config']};
 if(!Object.hasOwn(extra,m)||!Object.keys(a).every(k=>['mode','profile',...extra[m]].includes(k))||('profile'in a&&!['small','full'].includes(a.profile)))return false;
 if(m==='inventory')return true;
 if(m==='grounded')return typeof a.request==='string'&&a.request.trim().length>0&&a.request.length<=4096;
 if(m==='binary')return boundedModel(a.model);
 if(m==='formal'||m==='optimize')return formal(a.spec,m);
 if('config'in a&&!config(a.config))return false;
 if(m==='regression')return observations(a.observations,a.inputs,a.target)&&(!('spec'in a)||formal(a.spec,'mechanism'));
 return boundedModel(a.model)&&observations(a.observations,a.model.variables,a.target)&&formal(a.spec,'mechanism');
}

export function admitUploadedPlan(root){
 if(!Array.isArray(root)||root.length<1||root.length>12)return null;
 const seen=new Set(),tasks=[];let seconds=0,research=0;
 for(const n of root){
  if(!keys(n,'args,deps,id,op')||typeof n.id!=='string'||!/^[a-zA-Z0-9_-]{1,60}$/.test(n.id)||seen.has(n.id)||!Array.isArray(n.deps)||new Set(n.deps).size!==n.deps.length||!n.deps.every(d=>typeof d==='string'&&seen.has(d))||!object(n.args))return null;
  const a=n.args;
  if(n.op==='knowledge_frontier_inventory'){
   if(!keys(a,''))return null;
  }else if(n.op==='knowledge_genesis_research'){
   if(!genesis(a)||++research>1)return null;
  }else if(n.op==='knowledge_frontier_cooperative'){
   if(!keys(a,'')||++research>1)return null;
  }else if(['knowledge_r175_optimize','knowledge_r174_optimize'].includes(n.op)){
   const r174=n.op==='knowledge_r174_optimize';
   if(!Object.keys(a).every(k=>(r174?['model','seconds','query','policy']:['model','seconds']).includes(k))||!model(a.model)||typeof a.seconds!=='number'||!Number.isFinite(a.seconds)||a.seconds<.1||a.seconds>60)return null;
   if(r174&&('query'in a&&!['optimum','count_and_optimum'].includes(a.query)||'policy'in a&&!['auto','compiler','milp'].includes(a.policy)))return null;
   seconds+=a.seconds;
  }else return null;
  seen.add(n.id);tasks.push({id:n.id,op:n.op,dependencies:n.deps,variables:a.model?.variables.length??null,rows:a.model?.rows.length??null,seconds:a.seconds??null});
 }
 if(seconds>120||Buffer.byteLength(JSON.stringify(root),'utf8')>12000)return null;
 return {tasks,seconds,research_operations:research,scope:research?'Plano científico admitido, com execução privada de investigação. O orçamento numérico declarado não inclui o tempo de investigação; a revisão e os resultados ainda têm de ser verificados.':'Plano numérico admitido para execução; não é prova de ótimo, equivalência das ramificações nem resultado verificado.'};
}

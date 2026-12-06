import {createHash} from 'node:crypto';
import {escapeHTML as h} from './security.mjs';

export const REVIEWED='2026-12-06';
export const CATALOG=Object.freeze([
 {id:'ucup',name:'Universal Cup · Huawei LDPC',domain:'Comunicações / otimização',prize:38000,currency:'EUR',first:5000,entry:null,end:'2026-12-08T12:00:00Z',endLabel:'8 dez 2026 · 12:00 UTC',source:'https://challenge.ucup.ac/',rules:'IA permitida; participação individual. Relatório dos 30 melhores após o System Test.',relevance:98,stage:'Competição'},
 {id:'first-proof',name:'First Proof · Fourth Batch',domain:'Matemática / demonstração',prize:5000,currency:'USD',first:5000,entry:'2026-12-09',end:'2027-01-01',endLabel:'1 jan 2027 · entrega do sistema',source:'https://1stproof.org/fourth-batch.html',rules:'Candidatura até 9 dez; seleção de sistemas. Harness aberto; prémio condicionado a modelo de pesos abertos e superioridade sobre baseline.',relevance:96,stage:'Candidatura'},
 {id:'icpc',name:'ICPC Online Challenge 2 · Huawei',domain:'Algoritmos',prize:null,currency:null,first:null,entry:null,start:'2026-12-08T11:00:00Z',end:'2026-12-22T10:59:00Z',endLabel:'22 dez 2026 · 10:59 UTC',source:'https://codeforces.com/blog/entry/159049',direct:'https://codeforces.com/contest/2291',rules:'Prémios e elegibilidade a confirmar no anúncio oficial; verificar regras sobre ferramentas de IA antes de competir.',relevance:94,stage:'Competição'},
 {id:'frontier',name:'FrontierOR · MIT',domain:'Otimização combinatória',prize:21000,currency:'USD',first:10000,entry:'2026-12-28T04:59:00Z',entryLabel:'27 dez 2026 · 23:59 EST',end:'2027-02-14',endLabel:'14 fev 2027 · final',source:'https://frontieror-challenge.com/',rules:'Inscrição e track até 27 dez EST. Qualificação 4–31 jan; final 8–14 fev. Prémios exclusivos Main Track.',relevance:100,stage:'Inscrição'},
 {id:'quantum',name:'Google Quantum AI · VQCC',domain:'Computação quântica',prize:150000,currency:'USD',first:50000,entry:'2027-01-13',end:'2027-01-20',endLabel:'20 jan 2027',source:'https://www.kaggle.com/competitions/google-verifiable-quantum-circuit-compilation',rules:'Inscrição até 13 jan; verificar horas e regras Kaggle. Três tarefas: INVSQRT, DQI e FeMoCo.',relevance:99,stage:'Competição'},
 {id:'vesuvius',name:'Vesuvius Challenge · Grand Prize',domain:'Visão computacional / tomografia',prize:1000000,currency:'USD',first:null,entry:null,end:'2027-06-25',endLabel:'25 jun 2027',source:'https://scrollprize.org/prizes',rules:'Prémio Grand Prize; não confundir com o total de prémios abertos. Restrições de treino e critérios oficiais.',relevance:80,stage:'Competição'},
 {id:'clay',name:'Clay · Millennium Prize Problems',domain:'Matemática fundamental',prize:1000000,currency:'USD',first:null,entry:null,end:null,endLabel:'Sem prazo fixo',source:'https://www.claymath.org/millennium-problems/',rules:'Montante por problema não resolvido; reconhecimento sujeito às regras do Clay, publicação e aceitação científica. Não é uma competição de submissão direta.',relevance:90,stage:'Investigação de longo prazo'}
].map(Object.freeze));
const FILTERS=['relevance','deadline','prize'];
const SOURCES=['https://frontieror-challenge.com/','https://challenge.ucup.ac/','https://1stproof.org/fourth-batch.html','https://codeforces.com/blog/entry/159049','https://www.kaggle.com/competitions/google-verifiable-quantum-circuit-compilation','https://scrollprize.org/prizes','https://www.claymath.org/millennium-problems/'];
const money=(n,c)=>n==null?'Por confirmar':new Intl.NumberFormat('pt-PT',{style:'currency',currency:c,maximumFractionDigits:0}).format(n);
function due(s){return !s?Infinity:Date.parse(s.length===10?s+'T23:59:59Z':s);}
export function status(c,now=Date.now()){
 if(c.end&&due(c.end)<now)return 'Prazo publicado terminado';
 if(c.entry&&due(c.entry)<now)return 'Inscrição publicada terminada';
 if(c.start&&Date.parse(c.start)>now)return 'A iniciar';
 return c.end?c.stage:'Sem prazo fixo';
}
export function ordered(sort='relevance',currency='all',now=Date.now()){
 const rows=CATALOG.filter(c=>currency==='all'||c.currency===currency);
 const next=c=>c.entry&&due(c.entry)>=now?due(c.entry):due(c.end);
 const closed=c=>c.end&&due(c.end)<now?1:0;
 const cmp=(a,b)=>closed(a)-closed(b)||
  (sort==='deadline'?next(a)-next(b):sort==='prize'?(a.currency===b.currency?(b.prize??-1)-(a.prize??-1):String(a.currency??'ZZZ').localeCompare(String(b.currency??'ZZZ'))):b.relevance-a.relevance)||
  b.relevance-a.relevance||a.id.localeCompare(b.id);
 return [...rows].sort(cmp);
}
export function consultation(id){
 if(id==='omega-invariants')return 'Descobre invariantes de (x,y) -> (x+1,y+2x+1).';
 if(id==='omega-fibre')return 'Minimiza x-y na fibra de (x,y) -> (x+1,y+2x+1); estado inicial (2,7); limites [-4,4], [-4,4].';
 if(id==='algorithm-mission')return 'Missão livre para inventar algoritmos. Escolhe uma hipótese matemática, gera variantes, testa contra uma referência independente e apresenta os resultados e limitações.';
 const c=CATALOG.find(x=>x.id===id);
 return c?'Investiga '+c.name+'. Analisa o regulamento e os critérios oficiais ('+c.source+'), identifica requisitos, capacidades existentes, lacunas, hipóteses matemáticas, testes reproduzíveis e próximos passos. Não assumas que a consulta está resolvida; não submetas resultados automaticamente.':'';
}
const cache=new Map();
let pending=null,lastAttempt=0;
const TTL=6*60*60*1000;
async function probe(url,fetcher,now){
 if(!SOURCES.includes(url))throw Error('SOURCE_NOT_ALLOWLISTED');
 const previous=cache.get(url);
 try{
  const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(6000),headers:{'User-Agent':'NOVAMATRA-public-observatory/1.0','Accept':'text/html,application/json'}});
  if(!response.ok||!response.body)throw Error('SOURCE_UNAVAILABLE');
  const hash=createHash('sha256');let n=0;
  for await(const chunk of response.body){n+=chunk.byteLength;if(n>1500000)throw Error('SOURCE_LIMIT');hash.update(chunk);}
  if(n<100)throw Error('SOURCE_EMPTY');
  const fingerprint=hash.digest('hex');
  // A changed HTML hash can be cosmetic. Never treat it as a new verified prize or deadline.
  const changed=Boolean(previous?.reviewRequired||previous?.fingerprint&&previous.fingerprint!==fingerprint);
  return {checkedAt:new Date(now).toISOString(),fingerprint,reviewRequired:changed,state:changed?'ALTERACAO_A_REVER':'FONTE_ACESSIVEL'};
 }catch{return {checkedAt:new Date(now).toISOString(),fingerprint:previous?.fingerprint??null,reviewRequired:Boolean(previous?.reviewRequired),state:'FONTE_INDISPONIVEL'};}
}
export async function refreshSources({fetcher=fetch,now=Date.now(),force=false,enabled=process.env.DECREIA_OBSERVATORY_NETWORK!=='0'}={}){
 if(!enabled)return snapshot();
 if(pending)return pending;
 if(!force&&lastAttempt&&now-lastAttempt<TTL)return snapshot();
 lastAttempt=now;
 pending=Promise.all(SOURCES.map(async url=>[url,await probe(url,fetcher,now)])).then(rows=>{for(const [url,v] of rows)cache.set(url,v);return snapshot();}).finally(()=>{pending=null;});
 return pending;
}
export function snapshot(){return Object.fromEntries([...cache]);}
function checked(s){
 if(!s)return 'Fonte ainda não consultada nesta instância.';
 const label={FONTE_ACESSIVEL:'Fonte acessível (não revalida o regulamento)',ALTERACAO_A_REVER:'Alteração detetada: requer revisão',FONTE_INDISPONIVEL:'Fonte indisponível; dados anteriores preservados'}[s.state];
 return label+' · '+new Date(s.checkedAt).toLocaleString('pt-PT',{timeZone:'Europe/Lisbon'});
}
export function observatoryView({sort='relevance',currency='all',checks={},formToken='',now=Date.now()}={}){
 if(!FILTERS.includes(sort))sort='relevance';
 if(!['all','USD','EUR'].includes(currency))currency='all';
 const choice=(v,caption,current)=>'<option value="'+h(v)+'"'+(v===current?' selected':'')+'>'+h(caption)+'</option>';
 const rows=ordered(sort,currency,now);
 const cards=rows.map(c=>'<article class="obs-card"><div class="obs-top"><span>'+h(c.domain)+'</span><span>'+h(status(c,now))+'</span></div><h2>'+h(c.name)+'</h2><div class="obs-value">'+h(money(c.prize,c.currency))+'</div><p class="obs-meta">'+h(c.first!=null?'Primeiro prémio: '+money(c.first,c.currency):c.id==='clay'?'Por problema elegível':c.id==='vesuvius'?'Grand Prize':'Valor individual a confirmar')+'</p><dl><dt>Prazo</dt><dd>'+h(c.endLabel)+'</dd><dt>Inscrição</dt><dd>'+h(c.entryLabel||c.entry||'Consultar regras')+'</dd><dt>Afinidade estimada</dt><dd>'+h(c.relevance)+'/100</dd></dl><p>'+h(c.rules)+'</p><p class="obs-meta">Dados revistos: '+REVIEWED+' · '+h(checked(checks[c.source]))+'</p><div class="obs-actions"><a class="btn outline" href="'+h(c.direct||c.source)+'" target="_blank" rel="noopener noreferrer">Abrir desafio ↗</a><a href="'+h(c.source)+'" target="_blank" rel="noopener noreferrer">Regulamento</a><a href="/decreia?challenge='+h(c.id)+'#command">Preparar consulta privada</a></div></article>').join('');
 return '<section class="obs-head"><div class="eyebrow">OBSERVATÓRIO / 04</div><h1>Desafios mundiais<span>.</span></h1><p>Calendário de investigação, prémios e oportunidades. A afinidade é uma prioridade editorial, não uma previsão de sucesso.</p><div class="obs-toolbar"><form method="get" action="/decreia/observatorio"><label>Ordenar<select name="sort">'+choice('relevance','Relevância',sort)+choice('deadline','Prazo mais próximo',sort)+choice('prize','Prémio (por moeda)',sort)+'</select></label><label>Moeda<select name="currency">'+choice('all','Todas',currency)+choice('EUR','EUR',currency)+choice('USD','USD',currency)+'</select></label><button class="btn">Aplicar</button></form><form method="post" action="/decreia/observatorio/atualizar">'+formToken+'<button class="btn outline">Consultar fontes agora</button></form></div><p class="small">As datas alteram o estado automaticamente. As fontes são consultadas ao abrir o painel, no máximo de 6 em 6 horas por instância, ou manualmente. Alterações de conteúdo exigem revisão humana; o painel não inventa novos prazos ou prémios. Datas sem hora são apresentadas como indicativas. Não convertemos moedas.</p></section><div class="obs-grid">'+cards+'</div><section class="obs-directory"><h2>Descobrir novos desafios</h2><p>Diretórios externos para encontrar oportunidades; não representam candidaturas automaticamente elegíveis.</p><a href="https://www.kaggle.com/competitions" rel="noopener noreferrer" target="_blank">Kaggle</a> · <a href="https://submission.md/" rel="noopener noreferrer" target="_blank">Open Challenge List</a> · <a href="https://www.claymath.org/millennium-problems/" rel="noopener noreferrer" target="_blank">Clay</a></section>';
}

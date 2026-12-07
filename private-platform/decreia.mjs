import {initializeIntake,multipartIntake,scopeFor,storeAttachedOrder,listFiles,readFile,deleteFiles,attachmentView} from './decreia-intake.mjs';
import {analyzeAttached,analysisView,createDerivedOrder} from './decreia-attachment-analysis.mjs';
import {refreshSources,observatoryView,consultation} from './decreia-observatory.mjs';
import {randomUUID} from 'node:crypto';
import {consolePage,loginView,dashboardView} from './decreia-view.mjs';
import {rateLimit} from 'express-rate-limit';
import {randomSecret,digest,safeCompare,protectPassword,checkPassword,escapeHTML as h} from './security.mjs';
import {client,settings,normalizeOrder,detectMode,validId} from './decreia-bridge.mjs';
import {evidenceSeed} from './decreia-evidence-seed.mjs';
import {reportModel,readerHTML,reportHTML,reportText} from './decreia-report.mjs';
import {formats,exportReport} from './decreia-exports.mjs';
let activeDocumentExports=0;
const documentExportLimit=Math.min(2,Math.max(1,Number.parseInt(process.env.DECREIA_DOCUMENT_MAX_ACTIVE||'1',10)||1));
import {residentSettings,residentReady,residentExecute,residentEligible} from './decreia-resident.mjs';
const COOKIE='__Host-nm_decreia';
const ACTIVE=['DISPATCHING','DISPATCHED','RUNNING','DISPATCH_UNCERTAIN','RESIDENT_RUNNING'];
const RELOADABLE=[...ACTIVE.filter(s=>s!=='RESIDENT_RUNNING'),'RESIDENT_RUNNING','RESULT_RETRIEVAL_PENDING'];
const labels={ATTACHMENTS_STORED:'Anexos recebidos — análise pendente',RESIDENT_RUNNING:'Execução residente em curso',RESIDENT_UNCERTAIN:'Recibo residente incerto — não duplicar',RECEIVED:'Registado',BLOCKED_CONFIG:'Ligação científica por configurar',BLOCKED_GATE:'Revisão por qualificar / ligação indisponível',BLOCKED_CAPACITY:'Limite de pedidos ativos',DISPATCHING:'A enviar',DISPATCHED:'Enviado ao motor',RUNNING:'Em execução',DISPATCH_UNCERTAIN:'Envio incerto — não duplicar',RESULT_RETRIEVAL_PENDING:'Execução terminada — recibo por verificar',RESULT_STORED:'Resultado guardado',RUN_FAILED:'Execução falhou',REJECTED:'Pedido recusado'};
function timingView(job){
 if(!job.result_raw)return '';
 const receipt=JSON.parse(job.result_raw),t=receipt.timing;
 const fmt=n=>!Number.isSafeInteger(n)||n<0?'Não medido':n>=1e9?(n/1e9).toFixed(3)+' s':(n/1e6).toFixed(3)+' ms';
 const elapsed=Date.parse(job.updated_at)-Date.parse(job.created_at);
 const total=Number.isFinite(elapsed)&&elapsed>=0?elapsed*1e6:null;
 const values=[['Interpretação',t?.interpretation_ns],['Aquisição de fontes externas',t?.acquisition_ns],['Cálculo científico',t?.calculation_ns],['Qualificação e preparação',t?.gate_ns],['Outros custos internos',t?.other_ns],['Total no motor',t?.total_ns??receipt.elapsed_ns],['Total até recibo guardado',total]];
 return '<section aria-label="Telemetria"><h2>Telemetria de execução</h2>'+values.map(([label,n])=>'<p><strong>'+h(label)+'</strong> — '+h(fmt(n))+'</p>').join('')+'<p class="small">Tempos reais medidos. O total até recibo inclui fila, comunicação, preparação e intervalo de consulta. O cálculo de planos inclui orquestração. Nas revisões anteriores a I109, a aquisição externa pode estar incluída no cálculo.</p></section>';
}
export async function initializeDecreia(query){
 await query('CREATE TABLE IF NOT EXISTS nm_decreia_access (id integer PRIMARY KEY CHECK(id=1),salt text NOT NULL,password_hash text NOT NULL,changed_at timestamptz NOT NULL DEFAULT now())');
 await query('CREATE TABLE IF NOT EXISTS nm_decreia_sessions (id_digest text PRIMARY KEY,csrf text NOT NULL,expires_at timestamptz NOT NULL)');
 await query('CREATE TABLE IF NOT EXISTS nm_decreia_jobs (id uuid PRIMARY KEY,mode text NOT NULL CHECK(mode IN (\'natural\',\'plan\',\'inventory\')),command text NOT NULL,request_sha256 text NOT NULL,commit_sha text,run_id bigint,status text NOT NULL,detail text,result_raw text,receipt_sha256 text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now())');
 await query('CREATE INDEX IF NOT EXISTS nm_decreia_jobs_created ON nm_decreia_jobs(created_at DESC)');
 await initializeIntake(query);
}
export function mountDecreia(app,{query,pool,wrap,page,requireAdmin,requireCsrf,csrf,limit,audit}){
 const sendLimit=rateLimit({windowMs:600000,limit:6,standardHeaders:'draft-7',legacyHeaders:false});
 const readLimit=rateLimit({windowMs:60000,limit:20,standardHeaders:'draft-7',legacyHeaders:false});
 const formToken=req=>'<input type="hidden" name="_csrf" value="'+h(req.decreiaActor.csrf)+'">';
 const render=(req,res,title,body,status=200,extra='')=>res.status(status).send(consolePage(title,body,req,extra));
 const actor=wrap(async(req,res,next)=>{
   if(req.actor?.stage===2){req.decreiaActor={kind:'owner',csrf:req.actor.csrf};return next();}
   const raw=(req.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='));
   const token=raw?.slice(COOKIE.length+1);
   if(token&&/^[a-f0-9]{64}$/.test(token)){
     const q=await query('SELECT csrf FROM nm_decreia_sessions WHERE id_digest=$1 AND expires_at>now()',[digest(token)]);
     if(q.rows[0])req.decreiaActor={kind:'console',csrf:q.rows[0].csrf,token};
   }
   next();
 });
 const protect=(req,res,next)=>req.decreiaActor?next():res.redirect(303,'/decreia/entrar');
 const verifyCsrf=(req,res,next)=>req.decreiaActor&&typeof req.body?._csrf==='string'&&safeCompare(req.decreiaActor.csrf,req.body._csrf)?next():res.sendStatus(403);
 const getJob=async id=>validId(id)?(await query('SELECT * FROM nm_decreia_jobs WHERE id=$1',[id])).rows[0]:null;
 const visibleJob=async(req,id)=>{const j=await getJob(id);return j&&(!j.attachment_scope||req.decreiaActor.kind==='owner'||j.attachment_scope===scopeFor(req.decreiaActor))?j:null;};
 const setStatus=(id,status,detail=null)=>query('UPDATE nm_decreia_jobs SET status=$2,detail=$3,updated_at=now() WHERE id=$1 AND result_raw IS NULL',[id,status,detail]);
 async function dispatchJob(job){
   const cfg=settings();
   if(!cfg){await setStatus(job.id,'BLOCKED_CONFIG');return;}
   // Serialize reservation of limited runner slots, not the network call.
   const db=await pool.connect();let reserved=false;
   try{
     await db.query('BEGIN');
     await db.query('SELECT pg_advisory_xact_lock(87942101)');
     const active=await db.query("SELECT count(*)::int AS n FROM nm_decreia_jobs WHERE status=ANY($1::text[])",[ACTIVE]);
     if(active.rows[0].n>=3)await db.query("UPDATE nm_decreia_jobs SET status='BLOCKED_CAPACITY',updated_at=now() WHERE id=$1 AND status=ANY($2::text[])",[job.id,['RECEIVED','BLOCKED_CONFIG','BLOCKED_GATE','BLOCKED_CAPACITY']]);
     else{
       const r=await db.query("UPDATE nm_decreia_jobs SET status='DISPATCHING',updated_at=now() WHERE id=$1 AND status=ANY($2::text[]) RETURNING id",[job.id,['RECEIVED','BLOCKED_CONFIG','BLOCKED_GATE','BLOCKED_CAPACITY']]);reserved=r.rowCount===1;
     }
     await db.query('COMMIT');
   }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
   if(!reserved)return;
   const gh=client(cfg);let commit;
   try{commit=await gh.qualifiedCommit();}
   catch(e){const details={401:'GitHub HTTP 401 — credencial inválida ou expirada.',403:'GitHub HTTP 403 — acesso recusado; verificar permissões e limites da API.',404:'GitHub HTTP 404 — repositório ou workflow inacessível; verificar nome e acesso do token.',429:'GitHub HTTP 429 — limite temporário da API.'};const detail=details[e.status]||(e.message==='BASELINE_NOT_QUALIFIED'?'A API não devolveu uma qualificação push bem-sucedida para o commit atual.':e.message==='COMMIT_UNKNOWN'?'A API não devolveu um commit principal válido.':'Falha de comunicação ou resposta inválida da API GitHub.');await setStatus(job.id,'BLOCKED_GATE',detail);return;}
   await query("UPDATE nm_decreia_jobs SET commit_sha=$2,updated_at=now() WHERE id=$1 AND status='DISPATCHING'",[job.id,commit]);
   const resident=residentSettings();
   if(residentEligible(job)&&await residentReady(resident,fetch,commit)){
     await setStatus(job.id,'RESIDENT_RUNNING');
     try{
       const result=await residentExecute(resident,{...job,commit_sha:commit});
       await query("UPDATE nm_decreia_jobs SET result_raw=$2,receipt_sha256=$3,status='RESULT_STORED',detail=$4,updated_at=now() WHERE id=$1 AND result_raw IS NULL",[job.id,result.raw,result.receipt_sha256,result.status]);
     }catch(e){await setStatus(job.id,'RESIDENT_UNCERTAIN','O pedido foi enviado ao motor residente, mas o recibo não foi confirmado. Não foi repetido pelo GitHub.');}
     return;
   }
   try{
     let seed='[]';
     if(job.mode==='natural'&&process.env.DECREIA_EVIDENCE_SEED_ENABLED==='1'){
       try{
         const rows=(await query("SELECT id,commit_sha,request_sha256,result_raw,receipt_sha256 FROM nm_decreia_jobs WHERE mode='natural' AND status='RESULT_STORED' AND request_sha256=$1 AND updated_at>now()-interval '6 hours' ORDER BY updated_at DESC LIMIT 5",[job.request_sha256])).rows;
         seed=evidenceSeed(rows);
       }catch{/* cache failure is never a scientific execution failure */}
     }
     await gh.dispatch({...job,commit_sha:commit,public_evidence_seed:seed});
     await setStatus(job.id,'DISPATCHED');
   }catch(e){
     // A timeout can occur after acceptance. Never repeat an uncertain dispatch.
     await setStatus(job.id,[400,401,403,404,422].includes(e.status)?'REJECTED':'DISPATCH_UNCERTAIN','Verificar a ligação e o recibo da execução.');
   }
 }
 async function syncJob(job){
   if(!RELOADABLE.includes(job.status)||job.status==='RESIDENT_RUNNING')return job;
   const cfg=settings();
   if(!cfg)return job;
   try{
     const gh=client(cfg),run=await gh.runFor(job);
     if(!run)return job;
     if(!Number.isSafeInteger(run.id)||run.display_title!=='DECREIA '+job.id||run.event!=='workflow_dispatch'||run.head_branch!=='main'||run.head_sha!==job.commit_sha){await setStatus(job.id,'RUN_FAILED','Revisão ou identidade da execução divergente.');return await getJob(job.id);}
     await query('UPDATE nm_decreia_jobs SET run_id=$2 WHERE id=$1 AND result_raw IS NULL',[job.id,run.id]);
     if(run.status!=='completed'){await setStatus(job.id,'RUNNING');return await getJob(job.id);}
     if(run.conclusion!=='success'){await setStatus(job.id,'RUN_FAILED','A execução no motor não terminou com sucesso.');return await getJob(job.id);}
     try{
       const result=await gh.receipt(job,run);
       await query("UPDATE nm_decreia_jobs SET result_raw=$2,receipt_sha256=$3,status='RESULT_STORED',detail=$4,updated_at=now() WHERE id=$1 AND result_raw IS NULL",[job.id,result.raw,result.receipt_sha256,result.status]);
     }catch(e){await setStatus(job.id,'RESULT_RETRIEVAL_PENDING','O recibo ainda não pôde ser validado ou já expirou.');}
   }catch(e){/* Retain last observed state; no fabricated result. */}
   return await getJob(job.id);
 }
 app.get('/decreia/entrar',actor,wrap(async(req,res)=>{
   if(req.decreiaActor)return res.redirect(303,'/decreia');
   const configured=(await query('SELECT id FROM nm_decreia_access WHERE id=1')).rowCount===1;
   render(req,res,'DECREIA — acesso reservado',loginView(configured));
 }));
 app.post('/decreia/entrar',limit,wrap(async(req,res)=>{
   const a=(await query('SELECT salt,password_hash FROM nm_decreia_access WHERE id=1')).rows[0];
   if(!a||!checkPassword(req.body.code,a.salt,a.password_hash))return render(req,res,'Acesso recusado','<h1>Código inválido.</h1><a href="/decreia/entrar" class="btn">Tentar novamente</a>',401);
   const token=randomSecret(),csrfToken=randomSecret(16);
   await query('DELETE FROM nm_decreia_sessions WHERE expires_at<=now()');
   await query("INSERT INTO nm_decreia_sessions(id_digest,csrf,expires_at) VALUES($1,$2,now()+interval '4 hours')",[digest(token),csrfToken]);
   res.cookie(COOKIE,token,{httpOnly:true,secure:true,sameSite:'strict',path:'/',maxAge:4*3600000});
   await audit('decreia_login','session');res.redirect(303,'/decreia');
 }));
 app.get('/admin/decreia/seguranca',requireAdmin,wrap(async(req,res)=>{
   render(req,res,'DECREIA — credencial','<div class="eyebrow">PROPRIETÁRIO · SEGURANÇA</div><h1>Código privado DECREIA</h1><p>Cria um código exclusivo com pelo menos 24 caracteres. A alteração revoga todas as sessões da consola. Não altera as outras credenciais.</p><form class="form" method="post" action="/admin/decreia/seguranca">'+csrf(req)+'<label>Novo código<input name="code" type="password" minlength="24" maxlength="256" autocomplete="new-password" required></label><button class="btn">Gravar e revogar sessões anteriores</button></form><a href="/decreia">Abrir consola como proprietário</a>');
 }));
 app.post('/admin/decreia/seguranca',requireAdmin,requireCsrf,limit,wrap(async(req,res)=>{
   if(typeof req.body.code!=='string'||req.body.code.length<24||req.body.code.length>256)return res.sendStatus(400);
   const {salt,hash}=protectPassword(req.body.code);const db=await pool.connect();
   try{await db.query('BEGIN');await db.query('INSERT INTO nm_decreia_access(id,salt,password_hash) VALUES(1,$1,$2) ON CONFLICT(id) DO UPDATE SET salt=excluded.salt,password_hash=excluded.password_hash,changed_at=now()',[salt,hash]);await db.query('DELETE FROM nm_decreia_sessions');await db.query('COMMIT');}
   catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
   await audit('decreia_rotate_code','owner',1);res.redirect(303,'/decreia');
 }));
 app.post('/decreia/sair',actor,protect,verifyCsrf,wrap(async(req,res)=>{
   if(req.decreiaActor.kind==='console')await query('DELETE FROM nm_decreia_sessions WHERE id_digest=$1',[digest(req.decreiaActor.token)]);
   res.clearCookie(COOKIE,{httpOnly:true,secure:true,sameSite:'strict',path:'/'});res.redirect(303,'/decreia/entrar');
 }));
 app.get('/decreia/observatorio',actor,protect,readLimit,wrap(async(req,res)=>{
   const checks=await refreshSources();
   render(req,res,'DECREIA — observatório mundial',observatoryView({sort:req.query.sort,currency:req.query.currency,checks,formToken:formToken(req)}));
 }));
 app.post('/decreia/observatorio/atualizar',actor,protect,verifyCsrf,readLimit,wrap(async(req,res)=>{
   await refreshSources({force:true});
   res.redirect(303,'/decreia/observatorio');
 }));
 app.get('/decreia',actor,protect,wrap(async(req,res)=>{
   const rows=(await query("SELECT id,mode,status,detail,created_at FROM nm_decreia_jobs WHERE attachment_scope IS NULL OR attachment_scope=$1 OR $1='owner' ORDER BY created_at DESC LIMIT 100",[scopeFor(req.decreiaActor)])).rows;
   render(req,res,'DECREIA — consola',dashboardView(rows,Boolean(settings()),formToken(req),randomUUID(),req.decreiaActor.kind==='owner',labels,consultation(req.query.challenge))+'<p><a class="btn outline" href="/decreia/memoria">Memória científica</a></p>');
 }));
 app.post('/decreia/pedidos',actor,protect,sendLimit,multipartIntake,verifyCsrf,wrap(async(req,res)=>{
   if(!validId(req.body.id))return res.sendStatus(400);
   if(req.decreiaFiles?.length){
     let saved;try{saved=await storeAttachedOrder(pool,{id:req.body.id,command:req.body.command??'',scope:scopeFor(req.decreiaActor),files:req.decreiaFiles});}catch(e){if(e.message==='STORAGE_QUOTA')return render(req,res,'Armazenamento cheio','<h1>Limite privado de armazenamento atingido.</h1><p>Elimina anexos que já não são necessários.</p>',413);if(['UPLOAD_LIMIT','REQUEST_LIMIT','ACCESS_SCOPE'].includes(e.message))return res.sendStatus(400);throw e;}
     if(!saved.allowed)return res.sendStatus(409);
     if(saved.created)await audit('decreia_attachment_order','job',req.body.id);
     // A direct inventory request is already explicit authorization for the
     // read-only inventory. Keep the parent and original bytes unchanged.
     if(typeof req.body.command==='string'&&detectMode(req.body.command)==='inventory'){
       const r=await createDerivedOrder(pool,req.body.id,scopeFor(req.decreiaActor),'inventory');
       if(r?.created){await audit('decreia_attachment_scientific_order','job',r.job.id);await dispatchJob(r.job);}
     }
     return res.redirect(303,'/decreia/pedidos/'+req.body.id);
   }
   let order;try{order=normalizeOrder(req.body.mode,req.body.command||'');}catch(e){return render(req,res,'Ordem inválida','<h1>Ordem fora do contrato científico.</h1><a href="/decreia">Voltar</a>',400);}
   const id=req.body.id;
   const inserted=await query("INSERT INTO nm_decreia_jobs(id,mode,command,request_sha256,status) VALUES($1,$2,$3,$4,'RECEIVED') ON CONFLICT(id) DO NOTHING RETURNING *",[id,order.mode,order.command,order.digest]);
   if(inserted.rowCount){await audit('decreia_order','job',id);await dispatchJob(inserted.rows[0]);}
   res.redirect(303,'/decreia/pedidos/'+id);
 }));
 app.post('/decreia/pedidos/:id/enviar',actor,protect,verifyCsrf,sendLimit,wrap(async(req,res)=>{
   const j=await visibleJob(req,req.params.id);if(!j)return res.sendStatus(404);
   if(['RECEIVED','BLOCKED_CONFIG','BLOCKED_GATE','BLOCKED_CAPACITY'].includes(j.status))await dispatchJob(j);
   res.redirect(303,'/decreia/pedidos/'+j.id);
 }));
 app.post('/decreia/pedidos/:id/analisar',actor,protect,verifyCsrf,sendLimit,wrap(async(req,res)=>{
   if(!['frontier_comparison','inventory','uploaded_plan'].includes(req.body.action)||!validId(req.params.id))return res.sendStatus(400);
   const r=await createDerivedOrder(pool,req.params.id,scopeFor(req.decreiaActor),req.body.action);
   if(!r)return res.sendStatus(404);if(r.unsupported)return res.sendStatus(422);
   if(r.created){await audit('decreia_attachment_scientific_order','job',r.job.id);await dispatchJob(r.job);}
   res.redirect(303,'/decreia/pedidos/'+r.job.id);
 }));
 app.get('/decreia/memoria',actor,protect,readLimit,wrap(async(req,res)=>{
   const page=typeof req.query.page==='string'&&/^\d{1,4}$/.test(req.query.page)?Math.min(1000,Math.max(1,Number(req.query.page))):1;
   const rows=(await query("SELECT id,command,commit_sha,receipt_sha256,result_raw,updated_at FROM nm_decreia_jobs WHERE status='RESULT_STORED' AND result_raw IS NOT NULL AND (attachment_scope IS NULL OR attachment_scope=$2 OR $2='owner') ORDER BY updated_at DESC,id DESC LIMIT 10 OFFSET $1",[(page-1)*10,scopeFor(req.decreiaActor)])).rows;
   const items=rows.map(j=>{
     let receipt,valid=false;
     try{receipt=JSON.parse(j.result_raw);valid=digest(j.result_raw)===j.receipt_sha256&&receipt.job_id===j.id&&receipt.commit===j.commit_sha;}catch{}
     return '<section><h2>'+h(String(j.command||'Inventário').slice(0,240))+'</h2><p>'+h(valid?'Integridade do recibo: confirmada · '+receipt.status:'Integridade não confirmada — não reutilizar')+'</p><p class="small">Revisão: '+h(j.commit_sha)+' · SHA-256: '+h(j.receipt_sha256)+'</p>'+(valid?'<p><a href="/decreia/pedidos/'+h(j.id)+'">Consultar investigação original</a></p>':'')+'</section>';
   }).join('');
   res.set('Cache-Control','private, no-store');
   render(req,res,'DECREIA — memória científica','<div class="eyebrow">KNOWLEDGE GATEWAY</div><h1>Memória científica</h1><p>Arquivo cumulativo das investigações guardadas, com integridade do recibo reavaliada. Integridade não equivale a validação científica externa; não há reutilização automática de conclusões.</p>'+ (items||'<p>Sem registos nesta página.</p>')+'<p>'+(page>1?'<a href="/decreia/memoria?page='+(page-1)+'">Anterior</a> · ':'')+(rows.length===10&&page<1000?'<a href="/decreia/memoria?page='+(page+1)+'">Seguinte</a> · ':'')+'<a href="/decreia">Voltar</a></p>');
 }));
 app.get('/decreia/pedidos/:id',actor,protect,wrap(async(req,res)=>{
   const j=await visibleJob(req,req.params.id);if(!j)return res.sendStatus(404);
   const retry=['RECEIVED','BLOCKED_CONFIG','BLOCKED_GATE','BLOCKED_CAPACITY'].includes(j.status);
   const scope=scopeFor(req.decreiaActor);let attachments='',heading=labels[j.status]||j.status,detail=j.detail||'';
   if(j.attachment_scope&&!j.attachment_parent_id){
     const rows=await listFiles(query,j.id,scope);attachments=attachmentView(j,rows,formToken(req));
     const a=await analyzeAttached(query,j,scope);const child=(await query("SELECT id,status,attachment_context->>'adapter' AS adapter FROM nm_decreia_jobs WHERE attachment_parent_id=$1 ORDER BY created_at,id",[j.id])).rows;
     attachments+=analysisView(j,a,formToken(req),child);
     if(a.inventory){heading='Inventário — consulta e anexos';detail='A consulta do motor atual é independente da inspeção do ficheiro. Consulte a execução associada.';}
     else if(a.reports.some(x=>x.stats)){heading='Anexos lidos — investigação científica';detail='Leitura do conteúdo concluída para os JSON suportados. A execução científica é apresentada separadamente.';}
   }else if(j.attachment_parent_id){attachments='<p>Consulta derivada de anexos: <a href="/decreia/pedidos/'+h(j.attachment_parent_id)+'">Pedido e ficheiros originais</a>.</p><p class="small">SHA-256 dos documentos de origem: '+h((j.attachment_context?.source_hashes||[]).join(', '))+'</p>';}
   res.set('Cache-Control','private, no-store');
   const reader=j.result_raw?readerHTML(reportModel(j))+'<p><a class="btn outline" href="/decreia/pedidos/'+h(j.id)+'/relatorio.html">Relatório científico (HTML)</a> <a class="btn outline" href="/decreia/pedidos/'+h(j.id)+'/relatorio.txt">Relatório científico (texto)</a> '+Object.keys(formats).map(format=>'<a class="btn outline" href="/decreia/pedidos/'+h(j.id)+'/documento/'+format+'">'+format.toUpperCase()+'</a>').join(' ')+'</p>':'';
   const result=j.result_raw?'<h2>Resultado científico</h2><p class="small">SHA-256 do recibo: '+h(j.receipt_sha256)+'</p><p><a class="btn outline" href="/decreia/pedidos/'+h(j.id)+'/resultado">Descarregar JSON original</a></p><pre class="decreia-output">'+h(JSON.stringify(JSON.parse(j.result_raw),null,2))+'</pre>':'<p class="small">Não existe ainda um resultado científico verificado e guardado.</p>';
   render(req,res,'DECREIA — resultado','<div class="eyebrow">ORDEM · '+h(j.id)+'</div><h1>'+h(heading)+'</h1><p class="small">'+h(detail)+'</p><p>Revisão: <code>'+h(j.commit_sha||'Ainda não atribuída')+'</code></p><p>Execução: '+h(j.run_id||'—')+'</p><p class="small">Portal: execução científica adaptativa R001 · revisão de instalação <code>'+h(/^[a-f0-9]{40}$/.test(process.env.RENDER_GIT_COMMIT||'')?process.env.RENDER_GIT_COMMIT:'não indicada pelo servidor')+'</code></p><h2>Pedido original</h2><pre class="decreia-output">'+h(j.command||(j.mode==='inventory'?'Inventário':'Sem instrução textual — apenas anexos'))+'</pre>' +attachments+reader+timingView(j)+result+(retry?'<form method="post" action="/decreia/pedidos/'+h(j.id)+'/enviar">'+formToken(req)+'<button class="btn">Enviar quando a ligação estiver pronta</button></form>':'')+(RELOADABLE.includes(j.status)?'<div id="decreia-poll" data-id="'+h(j.id)+'" data-status="'+h(j.status)+'"><p class="small">A consultar o estado da execução. Nenhuma nova tarefa é submetida.</p></div>':'')+'<p><a href="/decreia">Voltar ao centro de comando</a></p>',200,RELOADABLE.includes(j.status)?'<script src="/assets/decreia-console.js" defer></script>':'');
 }));
 app.get('/decreia/pedidos/:id/anexos/:ordinal',actor,protect,readLimit,wrap(async(req,res)=>{
   const j=await visibleJob(req,req.params.id);if(!j||!j.attachment_scope||!/^[1-5]$/.test(req.params.ordinal))return res.sendStatus(404);
   const f=await readFile(query,j.id,Number(req.params.ordinal),scopeFor(req.decreiaActor));if(!f)return res.sendStatus(404);
   res.set('Cache-Control','private, no-store');res.set('X-Content-Type-Options','nosniff');res.attachment(f.filename);res.type('application/octet-stream').send(f.payload);
 }));
 app.post('/decreia/pedidos/:id/anexos/eliminar',actor,protect,verifyCsrf,sendLimit,wrap(async(req,res)=>{
   const j=await visibleJob(req,req.params.id);if(!j||!j.attachment_scope)return res.sendStatus(404);
   await deleteFiles(query,j.id,scopeFor(req.decreiaActor));await audit('decreia_attachments_deleted','job',j.id);res.redirect(303,'/decreia/pedidos/'+j.id);
 }));
 app.get('/decreia/pedidos/:id/estado',actor,protect,readLimit,wrap(async(req,res)=>{
   let j=await visibleJob(req,req.params.id);if(!j)return res.sendStatus(404);
   j=await syncJob(j);res.json({status:j.status,detail:j.detail,stored:!!j.result_raw});
 }));
 for(const format of ['html','txt']) app.get('/decreia/pedidos/:id/relatorio.'+format,actor,protect,wrap(async(req,res)=>{
   const j=await visibleJob(req,req.params.id);if(!j||!j.result_raw)return res.sendStatus(404);
   const m=reportModel(j);
   res.set('Content-Disposition','attachment; filename="decreia-'+j.id+'-relatorio.'+format+'"');
   res.type(format==='html'?'text/html':'text/plain').send(format==='html'?reportHTML(m):reportText(m));
 }));
 app.get('/decreia/pedidos/:id/documento/:format',actor,protect,readLimit,wrap(async(req,res)=>{
   const format=req.params.format;if(!Object.hasOwn(formats,format))return res.sendStatus(404);
   const j=await visibleJob(req,req.params.id);if(!j||!j.result_raw)return res.sendStatus(404);
   if(activeDocumentExports>=documentExportLimit)return res.status(429).send('Existe outra exportação em curso. Tente novamente.');
   activeDocumentExports++;
   try{
     const data=await exportReport(format,reportModel(j),j.result_raw);
     res.set('Cache-Control','private, no-store');
     res.set('Content-Disposition','attachment; filename="decreia-'+j.id+'.'+format+'"');
     res.type(formats[format]).send(data);
   }finally{activeDocumentExports--;}

 }));
 app.get('/decreia/pedidos/:id/resultado',actor,protect,wrap(async(req,res)=>{
   const j=await visibleJob(req,req.params.id);if(!j||!j.result_raw)return res.sendStatus(404);
   res.set('Content-Disposition','attachment; filename="decreia-'+j.id+'.json"');res.type('application/json').send(j.result_raw);
 }));
}

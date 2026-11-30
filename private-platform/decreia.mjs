import {randomUUID} from 'node:crypto';
import {rateLimit} from 'express-rate-limit';
import {randomSecret,digest,safeCompare,protectPassword,checkPassword,escapeHTML as h} from './security.mjs';
import {client,settings,normalizeOrder,validId} from './decreia-bridge.mjs';
const COOKIE='__Host-nm_decreia';
const ACTIVE=['DISPATCHING','DISPATCHED','RUNNING','DISPATCH_UNCERTAIN'];
const RELOADABLE=[...ACTIVE,'RESULT_RETRIEVAL_PENDING'];
const labels={RECEIVED:'Registado',BLOCKED_CONFIG:'Ligação científica por configurar',BLOCKED_GATE:'Revisão por qualificar / ligação indisponível',BLOCKED_CAPACITY:'Limite de pedidos ativos',DISPATCHING:'A enviar',DISPATCHED:'Enviado ao motor',RUNNING:'Em execução',DISPATCH_UNCERTAIN:'Envio incerto — não duplicar',RESULT_RETRIEVAL_PENDING:'Execução terminada — recibo por verificar',RESULT_STORED:'Resultado guardado',RUN_FAILED:'Execução falhou',REJECTED:'Pedido recusado'};
export async function initializeDecreia(query){
 await query('CREATE TABLE IF NOT EXISTS nm_decreia_access (id integer PRIMARY KEY CHECK(id=1),salt text NOT NULL,password_hash text NOT NULL,changed_at timestamptz NOT NULL DEFAULT now())');
 await query('CREATE TABLE IF NOT EXISTS nm_decreia_sessions (id_digest text PRIMARY KEY,csrf text NOT NULL,expires_at timestamptz NOT NULL)');
 await query('CREATE TABLE IF NOT EXISTS nm_decreia_jobs (id uuid PRIMARY KEY,mode text NOT NULL CHECK(mode IN (\'natural\',\'plan\',\'inventory\')),command text NOT NULL,request_sha256 text NOT NULL,commit_sha text,run_id bigint,status text NOT NULL,detail text,result_raw text,receipt_sha256 text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now())');
 await query('CREATE INDEX IF NOT EXISTS nm_decreia_jobs_created ON nm_decreia_jobs(created_at DESC)');
}
export function mountDecreia(app,{query,pool,wrap,page,requireAdmin,requireCsrf,csrf,limit,audit}){
 const sendLimit=rateLimit({windowMs:600000,limit:6,standardHeaders:'draft-7',legacyHeaders:false});
 const readLimit=rateLimit({windowMs:60000,limit:20,standardHeaders:'draft-7',legacyHeaders:false});
 const formToken=req=>'<input type="hidden" name="_csrf" value="'+h(req.decreiaActor.csrf)+'">';
 const render=(req,res,title,body,status=200,extra='')=>res.status(status).send(page(title,'<div class="wrap decreia-shell">'+body+'</div>',req,extra));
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
 const verifyCsrf=(req,res,next)=>req.decreiaActor&&typeof req.body._csrf==='string'&&safeCompare(req.decreiaActor.csrf,req.body._csrf)?next():res.sendStatus(403);
 const getJob=async id=>validId(id)?(await query('SELECT * FROM nm_decreia_jobs WHERE id=$1',[id])).rows[0]:null;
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
   catch(e){await setStatus(job.id,'BLOCKED_GATE','Não foi confirmada a qualificação da revisão principal.');return;}
   await query("UPDATE nm_decreia_jobs SET commit_sha=$2,updated_at=now() WHERE id=$1 AND status='DISPATCHING'",[job.id,commit]);
   try{
     await gh.dispatch({...job,commit_sha:commit});
     await setStatus(job.id,'DISPATCHED');
   }catch(e){
     // A timeout can occur after acceptance. Never repeat an uncertain dispatch.
     await setStatus(job.id,[400,401,403,404,422].includes(e.status)?'REJECTED':'DISPATCH_UNCERTAIN','Verificar a ligação e o recibo da execução.');
   }
 }
 async function syncJob(job){
   if(!RELOADABLE.includes(job.status))return job;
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
   render(req,res,'DECREIA — acesso reservado','<div class="eyebrow">NOVA MATRA · ÁREA CIENTÍFICA PRIVADA</div><div class="page-head"><h1>DECREIA / TITAN</h1><p class="lead">Consola científica de investigação. O acesso não concede privilégios de administração da Nova Matra.</p></div>'+(configured?'<form class="form" method="post" action="/decreia/entrar"><label>Código privado DECREIA<input name="code" type="password" minlength="24" maxlength="256" autocomplete="current-password" required></label><button class="btn">Entrar na consola</button></form>':'<p class="small">O proprietário ainda tem de criar o código privado na área de gestão.</p>')+'<p><a href="/admin/decreia/seguranca">Configuração pelo proprietário</a></p><p><a href="https://www.novamatra.com/">Voltar à Nova Matra</a></p>');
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
 app.get('/decreia',actor,protect,wrap(async(req,res)=>{
   const rows=(await query('SELECT id,mode,status,detail,created_at FROM nm_decreia_jobs ORDER BY created_at DESC LIMIT 100')).rows;
   const table='<table class="index"><thead><tr><th>Ordem</th><th>Modo</th><th>Estado</th></tr></thead><tbody>'+rows.map(j=>'<tr><td><a href="/decreia/pedidos/'+h(j.id)+'">'+h(j.id.slice(0,8))+'</a><div class="small">'+h(new Date(j.created_at).toLocaleString('pt-PT',{timeZone:'Europe/Lisbon'}))+'</div></td><td>'+h(j.mode)+'</td><td>'+h(labels[j.status]||j.status)+'</td></tr>').join('')+'</tbody></table>';
   render(req,res,'DECREIA — consola','<div class="eyebrow">CENTRO DE COMANDO CIENTÍFICO · TITAN</div><div class="page-head"><h1>DECREIA</h1><p class="lead">Investigar · deduzir · calcular · verificar</p><p class="small">Fonte única: revisão qualificada do repositório científico privado. A cobertura dos submotores originais ainda não está integralmente certificada.</p></div><div class="technical">'+(settings()?'Ligação configurada · qualificação verificada a cada envio':'Ligação científica ainda não configurada · as ordens ficam gravadas sem execução')+'</div><form class="form" method="post" action="/decreia/pedidos">'+formToken(req)+'<input type="hidden" name="id" value="'+randomUUID()+'"><label>Modo<select name="mode"><option value="natural">Ordem científica em português (gramática controlada)</option><option value="plan">Plano científico estruturado (JSON)</option><option value="inventory">Inventário e estado do motor</option></select></label><label>Ordem ou problema<textarea name="command" rows="8" maxlength="12000" placeholder="Resolve a+b=3 com a,b inteiros positivos."></textarea></label><button class="btn">Registar e executar ordem</button></form><h2>Histórico de investigação</h2>'+table+(req.decreiaActor.kind==='owner'?'<a href="/admin/decreia/seguranca">Gerir código de acesso</a>':'<form method="post" action="/decreia/sair">'+formToken(req)+'<button class="btn outline">Terminar sessão científica</button></form>'));
 }));
 app.post('/decreia/pedidos',actor,protect,verifyCsrf,sendLimit,wrap(async(req,res)=>{
   if(!validId(req.body.id))return res.sendStatus(400);
   let order;try{order=normalizeOrder(req.body.mode,req.body.command||'');}catch(e){return render(req,res,'Ordem inválida','<h1>Ordem fora do contrato científico.</h1><a href="/decreia">Voltar</a>',400);}
   const id=req.body.id;
   const inserted=await query("INSERT INTO nm_decreia_jobs(id,mode,command,request_sha256,status) VALUES($1,$2,$3,$4,'RECEIVED') ON CONFLICT(id) DO NOTHING RETURNING *",[id,order.mode,order.command,order.digest]);
   if(inserted.rowCount){await audit('decreia_order','job',id);await dispatchJob(inserted.rows[0]);}
   res.redirect(303,'/decreia/pedidos/'+id);
 }));
 app.post('/decreia/pedidos/:id/enviar',actor,protect,verifyCsrf,sendLimit,wrap(async(req,res)=>{
   const j=await getJob(req.params.id);if(!j)return res.sendStatus(404);
   if(['RECEIVED','BLOCKED_CONFIG','BLOCKED_GATE','BLOCKED_CAPACITY'].includes(j.status))await dispatchJob(j);
   res.redirect(303,'/decreia/pedidos/'+j.id);
 }));
 app.get('/decreia/pedidos/:id',actor,protect,wrap(async(req,res)=>{
   const j=await getJob(req.params.id);if(!j)return res.sendStatus(404);
   const retry=['RECEIVED','BLOCKED_CONFIG','BLOCKED_GATE','BLOCKED_CAPACITY'].includes(j.status);
   const result=j.result_raw?'<h2>Resultado científico</h2><p class="small">SHA-256 do recibo: '+h(j.receipt_sha256)+'</p><p><a class="btn outline" href="/decreia/pedidos/'+h(j.id)+'/resultado">Descarregar JSON original</a></p><pre class="decreia-output">'+h(JSON.stringify(JSON.parse(j.result_raw),null,2))+'</pre>':'<p class="small">Não existe ainda um resultado científico verificado e guardado.</p>';
   render(req,res,'DECREIA — resultado','<div class="eyebrow">ORDEM · '+h(j.id)+'</div><h1>'+h(labels[j.status]||j.status)+'</h1><p class="small">'+h(j.detail||'')+'</p><p>Revisão: <code>'+h(j.commit_sha||'Ainda não atribuída')+'</code></p><p>Execução: '+h(j.run_id||'—')+'</p><h2>Pedido original</h2><pre class="decreia-output">'+h(j.command||'Inventário')+'</pre>'+result+(retry?'<form method="post" action="/decreia/pedidos/'+h(j.id)+'/enviar">'+formToken(req)+'<button class="btn">Enviar quando a ligação estiver pronta</button></form>':'')+(RELOADABLE.includes(j.status)?'<div id="decreia-poll" data-id="'+h(j.id)+'" data-status="'+h(j.status)+'"><p class="small">A consultar o estado da execução. Nenhuma nova tarefa é submetida.</p></div>':'')+'<p><a href="/decreia">Voltar ao centro de comando</a></p>',200,RELOADABLE.includes(j.status)?'<script src="/assets/decreia-console.js" defer></script>':'');
 }));
 app.get('/decreia/pedidos/:id/estado',actor,protect,readLimit,wrap(async(req,res)=>{
   let j=await getJob(req.params.id);if(!j)return res.sendStatus(404);
   j=await syncJob(j);res.json({status:j.status,detail:j.detail,stored:!!j.result_raw});
 }));
 app.get('/decreia/pedidos/:id/resultado',actor,protect,wrap(async(req,res)=>{
   const j=await getJob(req.params.id);if(!j||!j.result_raw)return res.sendStatus(404);
   res.set('Content-Disposition','attachment; filename="decreia-'+j.id+'.json"');res.type('application/json').send(j.result_raw);
 }));
}

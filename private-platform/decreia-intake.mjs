// Private attachment intake. Bounded archive inspection; no code execution or external providers.
import {inspectZip} from './decreia-zip.mjs';
import express from 'express';
import Busboy from 'busboy';
import {createHash} from 'node:crypto';
import {escapeHTML as h,digest} from './security.mjs';
export const MAX_FILES=5,MAX_BYTES=50*1024*1024,MAX_STORE=250*1024*1024;
const hash=b=>createHash('sha256').update(b).digest('hex');
let active=0;
const raw=express.raw({type:'multipart/form-data',limit:MAX_BYTES+256*1024,inflate:false});
export function parseMultipart(buffer,headers){
 return new Promise((resolve,reject)=>{
  const fields=Object.create(null),files=[];let total=0,bad=false;
  let bb;try{bb=Busboy({headers,defParamCharset:'utf8',limits:{files:MAX_FILES,fileSize:MAX_BYTES+1,fields:5,fieldSize:12001,parts:12,headerPairs:100}});}catch(e){reject(e);return;}
  bb.on('field',(name,value,info)=>{
   if(!['_csrf','id','mode','command'].includes(name)||Object.hasOwn(fields,name)||info.nameTruncated||info.valueTruncated){bad=true;return;}
   fields[name]=value;
  });
  bb.on('file',(name,stream,info)=>{
   if(name!=='attachments'){bad=true;stream.resume();return;}
   if(!info.filename){stream.resume();return;}
   const filename=String(info.filename).split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g,'').slice(0,200)||'anexo';
   const chunks=[];let bytes=0;
   stream.on('limit',()=>{bad=true;});
   stream.on('error',()=>{bad=true;});
   stream.on('data',chunk=>{
    bytes+=chunk.length;total+=chunk.length;
    if(total>MAX_BYTES||bytes>MAX_BYTES){bad=true;return;}
    if(!bad)chunks.push(chunk);
   });
   stream.on('end',()=>{if(stream.truncated)bad=true;if(!bad)files.push({filename,data:Buffer.concat(chunks),declaredType:String(info.mimeType||'').slice(0,100)});});
  });
  for(const name of ['partsLimit','filesLimit','fieldsLimit'])bb.on(name,()=>{bad=true;});
  bb.on('error',reject);
  bb.on('close',()=>bad?reject(Error('UPLOAD_LIMIT_OR_FORMAT')):resolve({fields,files}));
  bb.end(buffer);
 });
}
export function multipartIntake(req,res,next){
 if(!req.is('multipart/form-data')){req.decreiaFiles=[];return next();}
 if(active>=1)return res.status(429).send('Existe outro envio de ficheiros em curso.');
 active++;let released=false;const release=()=>{if(!released){released=true;active--;}};
 res.once('finish',release);res.once('close',release);
 raw(req,res,err=>{
  if(err){release();return res.status(err.status===413?413:400).send(err.status===413?'O envio excede 50 MiB no total. Divide o arquivo ou reduz o tamanho.':'Pedido multipart inválido. Volta a selecionar o ficheiro.');}
  if(!Buffer.isBuffer(req.body)){release();return res.sendStatus(400);}
  parseMultipart(req.body,req.headers).then(({fields,files})=>{
   req.body=fields;req.decreiaFiles=files;next();
  },()=>{release();res.status(400).send('Envio inválido. Limite: 5 ficheiros e 50 MiB no total.');});
 });
}
export function scopeFor(actor){
 if(actor?.kind==='owner')return 'owner';
 if(actor?.kind==='console'&&typeof actor.token==='string'&&/^[a-f0-9]{64}$/.test(actor.token))return 'session:'+digest(actor.token);
 throw Error('ACCESS_SCOPE');
}
export function inspectFile({filename,data,declaredType}){
 if(!Buffer.isBuffer(data)||data.length>MAX_BYTES)throw Error('FILE_LIMIT');
 const ext=(filename.split('.').pop()||'').toLowerCase();
 const starts=(s)=>data.subarray(0,s.length).equals(Buffer.from(s,'binary'));
 let kind='Binário / formato não identificado',preview=null,structure=null,archive=null;
 if(starts('%PDF-'))kind='PDF';
 else if(starts('\x89PNG\r\n\x1a\n'))kind='PNG';
 else if(starts('\xff\xd8\xff'))kind='JPEG';
 else if(starts('GIF87a')||starts('GIF89a'))kind='GIF';
 else if(starts('PK\x03\x04')||starts('PK\x05\x06')||starts('PK\x07\x08')||ext==='zip'){kind=({docx:'DOCX (contentor ZIP)',xlsx:'XLSX (contentor ZIP)',pptx:'PPTX (contentor ZIP)',odt:'ODT (contentor ZIP)',ods:'ODS (contentor ZIP)',epub:'EPUB (contentor ZIP)'})[ext]||'ZIP / contentor';archive=inspectZip(data);}
 else if(starts('\x1f\x8b'))kind='GZIP';
 else if(starts('7z\xbc\xaf\x27\x1c'))kind='7Z';
 else if(starts('Rar!\x1a\x07'))kind='RAR';
 else if(starts('SQLite format 3\x00'))kind='SQLite';
 else if(starts('\x89HDF\r\n\x1a\n'))kind='HDF5';
 else if(starts('\x7fELF')||starts('MZ'))kind='Executável / binário (não executado)';
 else if(data.length>=12&&starts('RIFF'))kind=({WAVE:'WAV',WEBP:'WebP','AVI ':'AVI'})[data.subarray(8,12).toString('ascii')]||'RIFF';
 else if(data.length>=12&&data.subarray(4,8).toString('ascii')==='ftyp')kind='MP4 / media';
 else if(starts('ID3'))kind='MP3';
 else if(starts('II*\x00')||starts('MM\x00*'))kind='TIFF';
 else if(data.length<=1024*1024){
  try{
   const text=new TextDecoder('utf-8',{fatal:true}).decode(data);
   if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text))throw Error('binary');
   kind='Texto UTF-8';preview=text.slice(0,2500);
   structure={characters:text.length,lines:text.length?text.split(/\r\n|\r|\n/).length:0};
   if(ext==='json'||/^\s*[\[{]/.test(text)){
    try{const j=JSON.parse(text);kind='JSON';structure.jsonType=Array.isArray(j)?'array':j===null?'null':typeof j;if(Array.isArray(j))structure.items=j.length;else if(j&&typeof j==='object')structure.keys=Object.keys(j).length;}catch{}
   }
   if(kind==='Texto UTF-8'&&['csv','tsv'].includes(ext))kind=ext.toUpperCase()+' (texto)';
   if(kind==='Texto UTF-8'&&['xml','svg','html','htm'].includes(ext))kind=ext.toUpperCase()+' (texto não renderizado)';
   if(kind==='Texto UTF-8'&&['py','js','ts','mjs','c','cpp','h','rs','go','java','lean','sh','ps1','sql','ipynb'].includes(ext))kind='Código / texto (não executado)';
  }catch{}
 }
 return {filename,declaredType,bytes:data.length,sha256:hash(data),kind,preview,structure,archive,analysis:archive?(archive.status==='INDEXED'?'ZIP_INDEXADO':'ZIP_A_REVER'):preview===null?'ADAPTADOR_PENDENTE':'TEXTO_INSPECIONADO'};
}
export async function initializeIntake(query){
 await query('ALTER TABLE nm_decreia_jobs ADD COLUMN IF NOT EXISTS attachment_scope text');
 await query('ALTER TABLE nm_decreia_jobs ADD COLUMN IF NOT EXISTS attachment_parent_id uuid REFERENCES nm_decreia_jobs(id) ON DELETE CASCADE');
 await query('ALTER TABLE nm_decreia_jobs ADD COLUMN IF NOT EXISTS attachment_context jsonb');
 await query("CREATE UNIQUE INDEX IF NOT EXISTS nm_decreia_one_attachment_action ON nm_decreia_jobs(attachment_parent_id,(attachment_context->>'adapter')) WHERE attachment_parent_id IS NOT NULL");
 await query('DROP INDEX IF EXISTS nm_decreia_one_attachment_execution');
 await query("CREATE TABLE IF NOT EXISTS nm_decreia_files (job_id uuid NOT NULL REFERENCES nm_decreia_jobs(id) ON DELETE CASCADE, ordinal integer NOT NULL CHECK(ordinal>=1 AND ordinal<=5), filename text NOT NULL, bytes integer NOT NULL CHECK(bytes>=0), sha256 text NOT NULL, metadata jsonb NOT NULL, payload bytea NOT NULL, PRIMARY KEY(job_id,ordinal), CHECK(octet_length(payload)=bytes))");
}
export async function storeAttachedOrder(pool,{id,command,scope,files}){
 if(!Array.isArray(files)||files.length<1||files.length>MAX_FILES||files.reduce((n,f)=>n+f.data.length,0)>MAX_BYTES)throw Error('UPLOAD_LIMIT');
 if(typeof command!=='string'||command.length>4096||Buffer.byteLength(command)>12000)throw Error('REQUEST_LIMIT');
 if(scope!=='owner'&&!/^session:[a-f0-9]{64}$/.test(scope))throw Error('ACCESS_SCOPE');
 const records=files.map(inspectFile),db=await pool.connect();
 try{
  await db.query('BEGIN');
  await db.query('SELECT pg_advisory_xact_lock(87942102)');
  const prior=await db.query('SELECT attachment_scope FROM nm_decreia_jobs WHERE id=$1',[id]);
  if(prior.rows.length){await db.query('ROLLBACK');return {created:false,allowed:prior.rows[0].attachment_scope===scope};}
  const used=Number((await db.query('SELECT COALESCE(sum(bytes),0) AS n FROM nm_decreia_files')).rows[0].n);
  if(used+records.reduce((n,r)=>n+r.bytes,0)>MAX_STORE)throw Error('STORAGE_QUOTA');
  const added=await db.query("INSERT INTO nm_decreia_jobs(id,mode,command,request_sha256,status,detail,attachment_scope) VALUES($1,'natural',$2,$3,'ATTACHMENTS_STORED',$4,$5) ON CONFLICT(id) DO NOTHING RETURNING id",[id,command,hash(command),'Anexos guardados e inspecionados. A análise científica integrada dos ficheiros está pendente.',scope]);
  if(!added.rowCount){await db.query('ROLLBACK');return {created:false,allowed:false};}
  for(let i=0;i<records.length;i++){const f=records[i];await db.query('INSERT INTO nm_decreia_files(job_id,ordinal,filename,bytes,sha256,metadata,payload) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,i+1,f.filename,f.bytes,f.sha256,JSON.stringify(f),files[i].data]);}
  await db.query('COMMIT');return {created:true,allowed:true};
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
export async function listFiles(query,id,scope){
 return (await query("SELECT f.ordinal,f.metadata FROM nm_decreia_files f JOIN nm_decreia_jobs j ON j.id=f.job_id WHERE f.job_id=$1 AND ($2='owner' OR j.attachment_scope=$2) ORDER BY f.ordinal",[id,scope])).rows;
}
export async function readFile(query,id,ordinal,scope){
 const r=(await query("SELECT f.filename,f.sha256,f.payload FROM nm_decreia_files f JOIN nm_decreia_jobs j ON j.id=f.job_id WHERE f.job_id=$1 AND f.ordinal=$2 AND ($3='owner' OR j.attachment_scope=$3)",[id,ordinal,scope])).rows[0];
 if(r&&hash(r.payload)!==r.sha256)throw Error('ATTACHMENT_HASH_MISMATCH');
 return r;
}
export async function deleteFiles(query,id,scope){
 return query("DELETE FROM nm_decreia_files f USING nm_decreia_jobs j WHERE f.job_id=j.id AND f.job_id=$1 AND ($2='owner' OR j.attachment_scope=$2)",[id,scope]);
}
export function attachmentView(job,rows,token){
 if(!rows.length)return '<section><h2>Anexos</h2><p>Não existem ficheiros disponíveis (podem ter sido eliminados).</p></section>';
 return '<section class="attachment-results"><h2>Anexos recebidos</h2><p>Inspeção local de formato e integridade. Não constitui análise científica; o conteúdo não foi enviado ao motor remoto.</p>'+rows.map(({ordinal,metadata:m})=>'<article class="attachment-result"><h3>'+h(m.filename)+'</h3><p>'+h(m.kind)+' · '+h(m.bytes.toLocaleString('pt-PT'))+' bytes · '+h(m.analysis==='ZIP_INDEXADO'?'Arquivo indexado':m.analysis==='ZIP_A_REVER'?'Arquivo recebido — revisão necessária':m.analysis==='TEXTO_INSPECIONADO'?'Texto identificado':'Adaptador de análise pendente')+'</p><p class="small">SHA-256: <code>'+h(m.sha256)+'</code></p>'+(m.archive?archiveView(m.archive):'')+(m.structure?'<p>'+h(JSON.stringify(m.structure))+'</p>':'')+(m.preview!==null?'<details><summary>Pré-visualizar texto</summary><pre class="decreia-output">'+h(m.preview)+'</pre></details>':'')+'<a href="/decreia/pedidos/'+h(job.id)+'/anexos/'+ordinal+'">Descarregar original</a></article>').join('')+'<form method="post" action="/decreia/pedidos/'+h(job.id)+'/anexos/eliminar">'+token+'<button class="btn outline" type="submit">Eliminar todos os anexos deste pedido</button></form></section>';
}

function archiveView(a){
 if(a.entryCount===undefined)return '<p>ZIP preservado: '+h(a.reason||'Revisão necessária')+'</p>';
 return '<details open><summary>Conteúdo ZIP — '+h(a.entryCount)+' entradas</summary><p>'+h(a.uncompressedBytes.toLocaleString('pt-PT'))+' bytes declarados após descompressão · '+h(a.unsafeEntries)+' entradas inseguras · '+h(a.encryptedEntries)+' cifradas. Listagem limitada a '+h(a.listed)+' entradas.</p><div class="table-scroll"><table class="index"><thead><tr><th>Ficheiro</th><th>Bytes</th><th>Estado</th></tr></thead><tbody>'+a.entries.map(e=>'<tr><td>'+h(e.name)+'</td><td>'+h(e.bytes)+'</td><td>'+h(e.unsafe?'Não processado — caminho inseguro':e.encrypted?'Cifrado':e.directory?'Pasta':'Identificado')+'</td></tr>').join('')+'</tbody></table></div>'+a.samples.map(e=>'<details><summary>Texto: '+h(e.name)+'</summary><pre class="decreia-output">'+h(e.preview)+'</pre></details>').join('')+'<p class="small">'+h(a.scope)+'</p></details>';
}

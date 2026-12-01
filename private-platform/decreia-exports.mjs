// Native DECREIA exports; no scientific claims beyond the stored receipt.
import PDFDocument from 'pdfkit';
import {Document,Packer,Paragraph,TextRun,HeadingLevel} from 'docx';
import ExcelJS from 'exceljs';
import AdmZip from 'adm-zip';
import {createHash} from 'node:crypto';
import {reportHTML,reportText} from './decreia-report.mjs';
import {seriesChart} from './decreia-chart.mjs';
const utf=s=>Buffer.from(s,'utf8');
const sha=b=>createHash('sha256').update(b).digest('hex');
const val=v=>String(v??'');
const clean=s=>val(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');
const xml=s=>clean(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[x]));
function sections(m){
 return [['Pedido',m.request],['Resposta ao leitor',m.answer],['Estado',m.status],['Fontes',m.sources.map(s=>[s.name,s.url,s.scope].join(' — ')).join('\n')||'Não foram obtidas fontes externas.'],['Limitações',m.limits.join('\n')||'Consultar evidência técnica.'],['Plano e metodologia',JSON.stringify(m.plan,null,2)],['Telemetria (ns)',JSON.stringify(m.timing,null,2)],['Rastreabilidade','Ordem: '+m.jobId+'\nRevisão: '+m.revision+'\nSHA-256 do recibo: '+m.receiptHash],['Evidência técnica',JSON.stringify(m.evidence,null,2)]];
}
function pdf(m){return new Promise((resolve,reject)=>{
 const d=new PDFDocument({size:'A4',margin:52,info:{Title:'DECREIA — Relatório científico',Author:'DECREIA / TITAN'}}),chunks=[];
 d.on('data',x=>chunks.push(x));d.on('end',()=>resolve(Buffer.concat(chunks)));d.on('error',reject);
 d.fillColor('#16483e').font('Helvetica-Bold').fontSize(21).text('DECREIA / TITAN');d.moveDown(.3);d.fillColor('#172321').fontSize(17).text('Relatório científico');d.moveDown();
 for(const [title,body] of sections(m)){if(d.y>d.page.height-120)d.addPage();d.fillColor('#16483e').font('Helvetica-Bold').fontSize(12).text(title);d.moveDown(.25);d.fillColor('#172321').font('Helvetica').fontSize(10).text(clean(body),{lineGap:2});d.moveDown(.7);}d.end();
});}
async function docx(m){
 const children=[new Paragraph({text:'DECREIA / TITAN — Relatório científico',heading:HeadingLevel.TITLE})];
 for(const [title,body] of sections(m)){children.push(new Paragraph({text:title,heading:HeadingLevel.HEADING_1}));for(const line of clean(body).split('\n'))children.push(new Paragraph({children:[new TextRun(line)]}));}
 return Packer.toBuffer(new Document({creator:'DECREIA / TITAN',title:'Relatório científico',sections:[{children}]}));
}
const safeCell=s=>clean(s);
async function xlsx(m,raw){
 const w=new ExcelJS.Workbook();w.creator='DECREIA / TITAN';w.created=new Date(0);
 function sheet(name,headers,widths){const s=w.addWorksheet(name);s.columns=headers.map((header,i)=>({header,key:'c'+i,width:widths[i]}));s.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};s.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF16483E'}};s.views=[{state:'frozen',ySplit:1}];return s;}
 function addText(s,label,value){let t=safeCell(value);for(let i=0;i<Math.max(t.length,1);i+=30000)s.addRow([label,t.slice(i,i+30000)]);}
 const summary=sheet('Resumo',['Campo','Valor'],[30,100]);for(const [k,v] of sections(m).slice(0,8))addText(summary,k,v);summary.getColumn(2).alignment={wrapText:true,vertical:'top'};
 const sources=sheet('Fontes',['Nome','URL','Âmbito'],[38,85,80]);for(const s of m.sources)sources.addRow([safeCell(s.name),safeCell(s.url),safeCell(s.scope)]);
 const timing=sheet('Telemetria',['Métrica','Nanosegundos'],[40,25]);for(const [k,v] of Object.entries(m.timing))if(Number.isFinite(v))timing.addRow([k,v]);
 const cases=sheet('Testes',['Caso','Estado','Tempo (ns)'],[40,30,25]);for(const r of m.evidence.qualification?.cases||[])cases.addRow([safeCell(r.case),safeCell(r.status),Number.isFinite(r.elapsed_ns)?r.elapsed_ns:null]);
 const series=sheet('Observações',['Ano','Valor','Unidade'],[18,25,25]);for(const r of m.evidence.observations||[])if(Number.isInteger(r.year)&&Number.isFinite(r.value))series.addRow([r.year,r.value,safeCell(r.unit||m.evidence.unit||'')]);
 if(Array.isArray(m.evidence.series)&&m.evidence.series.length>1){
   const multi=sheet('Séries por entidade',['Entidade','Ano','Valor','Unidade'],[32,18,25,25]);
   for(const s of m.evidence.series.slice(0,4))for(const r of s.observations||[])if(Number.isInteger(r.year)&&Number.isFinite(r.value))multi.addRow([safeCell(s.country?.name),r.year,r.value,safeCell(r.unit)]);
 }
 const evidence=sheet('Recibo original',['Parte','JSON'],[15,120]);for(let i=0;i<raw.length;i+=30000)evidence.addRow([i/30000+1,raw.slice(i,i+30000)]);
 return Buffer.from(await w.xlsx.writeBuffer());
}
function svg(m){
 const rows=Object.entries(m.timing).filter(([k,v])=>k.endsWith('_ns')&&k!=='total_ns'&&Number.isFinite(v)&&v>=0);
 const max=Math.max(1,...rows.map(x=>x[1]));const height=90+rows.length*46;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="'+height+'" viewBox="0 0 900 '+height+'"><rect width="900" height="'+height+'" fill="white"/><text x="24" y="34" font-family="sans-serif" font-size="21" fill="#16483e">Telemetria medida — DECREIA</text>'+rows.map(([k,v],i)=>{const y=65+i*46;return '<text x="24" y="'+(y+12)+'" font-family="sans-serif" font-size="13">'+xml(k)+'</text><rect x="235" y="'+y+'" width="'+(v/max*480)+'" height="19" fill="#16483e"/><text x="725" y="'+(y+14)+'" font-family="sans-serif" font-size="13">'+(v/1e6).toFixed(3)+' ms</text>';}).join('')+(rows.length?'':'<text x="24" y="66" font-family="sans-serif">Sem telemetria disponível.</text>')+'</svg>';
}
export const formats={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',svg:'image/svg+xml',zip:'application/zip'};
export async function exportReport(format,m,raw){
 if(format==='pdf')return pdf(m);
 if(format==='docx')return docx(m);
 if(format==='xlsx')return xlsx(m,raw);
 if(format==='svg')return utf(seriesChart(m.evidence.observations,m.evidence.unit||'')||svg(m));
 if(format!=='zip')throw Error('UNSUPPORTED_FORMAT');
 const z=new AdmZip(),manifest=[];
 function add(name,b){z.addFile(name,b);manifest.push({file:name,bytes:b.length,sha256:sha(b)});}
 const dataset=m.evidence.dataset;
 const secondary=m.evidence.cross_source;
 if(typeof secondary?.raw_json==='string'&&sha(utf(secondary.raw_json))===secondary.sha256)add('dados/fonte-comparacao.json',utf(secondary.raw_json));
 if(Array.isArray(secondary?.comparisons))add('dados/comparacao.json',utf(JSON.stringify(secondary.comparisons,null,2)));
 if(typeof dataset?.raw_json==='string'&&sha(utf(dataset.raw_json))===dataset.sha256)add('dados/fonte-original.json',utf(dataset.raw_json));
 if(Array.isArray(m.evidence.observations))add('dados/observacoes.json',utf(JSON.stringify(m.evidence.observations,null,2)));
 if(Array.isArray(m.evidence.series)&&m.evidence.series.length>1)for(const s of m.evidence.series.slice(0,4)){
   const code=s.country?.code;if(typeof code!=='string'||!/^[A-Z]{3}$/.test(code))continue;
   if(typeof s.dataset?.raw_json==='string'&&sha(utf(s.dataset.raw_json))===s.dataset.sha256)add('dados/'+code+'-fonte.json',utf(s.dataset.raw_json));
   if(Array.isArray(s.observations))add('dados/'+code+'-observacoes.json',utf(JSON.stringify(s.observations,null,2)));
   const chart=seriesChart(s.observations,m.evidence.indicator_metadata?.unit||'');if(chart)add('dados/'+code+'-serie.svg',utf(chart));
 }
 if(Array.isArray(m.evidence.discovery?.provenance))for(const [i,s] of m.evidence.discovery.provenance.entries()){
   if(typeof s.raw_json==='string'&&sha(utf(s.raw_json))===s.sha256)add('fontes/bibliografia-'+i+'.json',utf(s.raw_json));
 }
 add('recibo.json',utf(raw));add('relatorio.html',utf(reportHTML(m)));add('relatorio.txt',utf(reportText(m)));
 for(const f of ['pdf','docx','xlsx'])add('relatorio.'+f,await exportReport(f,m,raw));
 add('telemetria.svg',utf(svg(m)));
 const graph=seriesChart(m.evidence.observations,m.evidence.unit||'');if(graph)add('dados/serie.svg',utf(graph));
 for(const f of m.evidence.files||[])if(typeof f.path==='string'&&/^[a-zA-Z0-9_-]+\.py$/.test(f.path)&&typeof f.source==='string'&&sha(utf(f.source))===f.sha256&&!manifest.some(x=>x.file==='codigo/'+f.path))add('codigo/'+f.path,utf(f.source));
 z.addFile('MANIFESTO_SHA256.json',utf(JSON.stringify({scope:'Ficheiros efetivamente presentes; não certifica validade científica externa',files:manifest},null,2)));
 return z.toBuffer();
}

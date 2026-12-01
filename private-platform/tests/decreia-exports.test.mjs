import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import AdmZip from 'adm-zip';
import ExcelJS from 'exceljs';
import {reportModel} from '../decreia-report.mjs';
import {exportReport} from '../decreia-exports.mjs';
const raw=JSON.stringify({status:'EVIDENCE_REQUIRED',commit:'a'.repeat(40),result:{answer:null,plan:{sources:[]}},timing:{interpretation_ns:123,calculation_ns:456,total_ns:579}});
const m=reportModel({result_raw:raw,command:'Qual o ano mais chuvoso?',id:'test',receipt_sha256:createHash('sha256').update(raw).digest('hex')});
test('native documents and complete archive',async()=>{
 const p=await exportReport('pdf',m,raw);assert.equal(p.subarray(0,5).toString(),'%PDF-');
 const d=new AdmZip(await exportReport('docx',m,raw));assert.ok(d.getEntry('word/document.xml'));
 const x=await exportReport('xlsx',m,raw);const w=new ExcelJS.Workbook();await w.xlsx.load(x);assert.ok(w.getWorksheet('Telemetria'));assert.equal(w.getWorksheet('Recibo original').getCell('B2').value,raw);
 const s=await exportReport('svg',m,raw);assert.match(s.toString(),/Telemetria medida/);
 const z=new AdmZip(await exportReport('zip',m,raw));const manifest=JSON.parse(z.readAsText('MANIFESTO_SHA256.json'));
 assert.equal(z.readAsText('recibo.json'),raw);
 assert.equal(manifest.files.length,7);
 for(const f of manifest.files){const b=z.readFile(f.file);assert.equal(b.length,f.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),f.sha256);}
});

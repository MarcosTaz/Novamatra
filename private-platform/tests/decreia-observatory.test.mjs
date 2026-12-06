import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG,status,ordered,consultation,observatoryView,refreshSources} from '../decreia-observatory.mjs';
test('catalog source, dates, currency separation and prizes',()=>{
 assert.equal(CATALOG.length,7);
 assert.equal(ordered('deadline','all',Date.parse('2026-12-06'))[0].id,'ucup');
 assert.equal(ordered('prize','USD',Date.parse('2026-12-06'))[0].prize,1000000);
 assert.equal(ordered('prize','EUR').length,1);
 assert.equal(status(CATALOG[0],Date.parse('2026-12-09')),'Prazo publicado terminado');
 assert.equal(status(CATALOG[2],Date.parse('2026-12-06')),'A iniciar');
 assert.equal(status(CATALOG[6]),'Sem prazo fixo');
 assert.equal(consultation('<script>'),'');
 assert.match(consultation('frontier'),/Não assumas/);
});
test('render controls are escaped and no arbitrary URL is accepted',()=>{
 const html=observatoryView({sort:'<script>',currency:'<script>',checks:{[CATALOG[0].source]:{state:'FONTE_ACESSIVEL',checkedAt:'2026-12-06T12:00:00Z'}}});
 assert(!html.includes('<script>'));
 assert.match(html,/Preparar consulta privada/);
 assert.match(html,/Dados revistos: 2026-12-06/);
 assert.match(html,/não revalida o regulamento/);
});
test('bounded source checks, TTL and change/failure preserved',async()=>{
 const now=Date.parse('2026-12-06T12:00:00Z');let calls=0;
 const f=async(url,o)=>{calls++;assert(CATALOG.some(c=>c.source===url));assert.equal(o.redirect,'error');return new Response('A'.repeat(120));};
 let r=await refreshSources({fetcher:f,now,force:true,enabled:true});
 assert.equal(calls,7);assert.equal(r[CATALOG[0].source].state,'FONTE_ACESSIVEL');
 await refreshSources({fetcher:f,now:now+1000,enabled:true});assert.equal(calls,7);
 r=await refreshSources({fetcher:async()=>new Response('B'.repeat(120)),now:now+2000,force:true,enabled:true});
 assert.equal(r[CATALOG[0].source].state,'ALTERACAO_A_REVER');
 r=await refreshSources({fetcher:async()=>{throw Error('network');},now:now+3000,force:true,enabled:true});
 assert.equal(r[CATALOG[0].source].state,'FONTE_INDISPONIVEL');assert(r[CATALOG[0].source].reviewRequired);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {validPostOrigin} from '../post-origin.mjs';
import {consolePage,loginView,dashboardView} from '../decreia-view.mjs';
const request=(headers,method='POST')=>({method,get:k=>headers[k]});
const host='novamatra-private-portal.onrender.com';
test('production origin guard accepts legitimate navigation but rejects cross-origin requests',()=>{
 assert(validPostOrigin(request({host,origin:'https://'+host}),true));
 assert(validPostOrigin(request({host,origin:'null','sec-fetch-site':'same-origin','sec-fetch-mode':'navigate','sec-fetch-dest':'document'}),true));
 assert(!validPostOrigin(request({host,origin:'null'}),true));
 assert(!validPostOrigin(request({host,origin:'https://foreign.invalid','sec-fetch-site':'same-origin'}),true));
 assert(!validPostOrigin(request({host,origin:'https://'+host,'sec-fetch-site':'cross-site'}),true));
 assert(!validPostOrigin(request({host,origin:'http://'+host}),true));
 assert(validPostOrigin(request({},'GET'),true));
});
test('dedicated console uses real order counts and preserves escaped user values',()=>{
 const html=consolePage('DECREIA',dashboardView([{id:'<script>12345678',mode:'natural',status:'RESULT_STORED',created_at:'2026-11-30T00:00:00Z'}],false,'<input name="_csrf" value="test">','job-1',false,{}),{decreiaActor:{kind:'console'}});
 assert(html.includes('Histórico de investigação'));assert(html.includes('Ligação científica pendente'));assert(html.includes('Últimos 100 pedidos'));assert(!html.includes('<script>12345678'));assert(html.includes('/assets/decreia-center.css'));
 assert(html.includes('name="mode" value="auto"'));assert(html.includes('enctype="multipart/form-data"'));assert(html.includes('name="attachments" multiple'));assert(!html.includes('<select name="mode"'));assert(loginView(true).includes('autocomplete="current-password"'));assert(!loginView(false).includes('name="code"'));assert(!consolePage('Acesso',loginView(true)).includes('Centro de comando</a>'));
});

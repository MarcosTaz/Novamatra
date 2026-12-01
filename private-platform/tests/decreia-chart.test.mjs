import test from 'node:test';
import assert from 'node:assert/strict';
import {seriesChart} from '../decreia-chart.mjs';
test('annual chart preserves gaps and escapes labels',()=>{
 const s=seriesChart([{year:2000,value:1},{year:2001,value:2},{year:2003,value:4}],'<script>');
 assert.match(s,/<svg/);assert.match(s,/&lt;script&gt;/);assert.doesNotMatch(s,/<script>/);
 assert.match(s,/d=" M[^"]+ L[^"]+ M[^"]+"/);
 assert.match(s,/2003: 4/);
});
test('rejects duplicate or nonfinite observations',()=>{
 assert.equal(seriesChart([{year:2000,value:1},{year:2000,value:2}]),'');
 assert.equal(seriesChart([{year:2000,value:1},{year:2001,value:Infinity}]),'');
});

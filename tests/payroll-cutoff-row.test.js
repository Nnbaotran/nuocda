import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('payroll cutoff and reminder share one responsive row, date guard preserved',async()=>{
 const source=await readFile(new URL('../src/modules/payroll/payroll-view.js',import.meta.url),'utf8');
 const panel=source.match(/<div class="([^"]+)" data-cutoff-panel>([\s\S]*?)<\/div>/);
 assert.ok(panel);assert.ok(panel[1].includes('grid-cols-[minmax(0,1fr)_auto]'));assert.ok(panel[1].includes('sm:grid-cols-[auto_minmax(0,1fr)_auto]'));
 assert.match(panel[2],/data-close-date type="date"/);assert.match(panel[2],/max="\$\{todayVN\(\)\}" required/);
 assert.match(panel[2],/data-payroll-reminder/);assert.doesNotMatch(panel[2],/<p\b/);
 assert.match(source,/validateDateFields\(cutoffPanel\)/);
});

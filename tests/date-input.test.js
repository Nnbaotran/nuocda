import test from 'node:test';
import assert from 'node:assert/strict';
import { displayInputDate, parseInputDate, fromLocalInputVN, todayVN } from '../src/lib/dates.js';
test('date display is fixed dd/mm/yyyy and ISO remains canonical', () => {
  assert.equal(displayInputDate('2026-12-02'),'02/12/2026');
  assert.equal(parseInputDate('2/12/2026'),'2026-12-02');
  assert.equal(parseInputDate('29/02/2024'),'2024-02-29');
  for(const d of ['02/29/2026','29/02/2026','31/04/2026','2026-12-02']) assert.equal(parseInputDate(d),'');
});
test('datetime and Vietnamese midnight', () => {
  assert.equal(displayInputDate('2026-12-02T13:05',true),'02/12/2026 13:05');
  assert.equal(parseInputDate('02/12/2026 13:05',true),'2026-12-02T13:05');
  assert.equal(parseInputDate('02/12/2026 24:00',true),'');
  assert.equal(fromLocalInputVN('2026-12-02T13:05'),'2026-12-02T13:05:00+07:00');
  assert.equal(todayVN(new Date('2026-12-01T17:00:00Z')),'2026-12-02');
});

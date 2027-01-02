import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ATT_ORDER, ATT_STATUS, basePay, computePay, daysInMonth, monthRange, shiftMonth, sumUnits, payrollCashTotal, roundedPayrollNet, correctedSalary, correctionGridTotals, toCSV } from '../src/modules/payroll/logic.js';

test('daysInMonth: số ngày thực tế, kể cả năm nhuận', () => {
  assert.equal(daysInMonth('2026-02'), 28);
  assert.equal(daysInMonth('2028-02'), 29);
  assert.equal(daysInMonth('2026-11'), 30);
  assert.equal(daysInMonth('2026-01'), 31);
  assert.deepEqual(monthRange('2026-02'), { from: '2026-02-01', to: '2026-02-28' });
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
});

test('lương tháng luôn chia 30 kể cả tháng 28, 29 hoặc 31 ngày', () => {
  for(const days of [28,29,30,31]) assert.equal(basePay('monthly',6000000,1,days),200000);
  assert.equal(basePay('monthly',6000000,21,28),4200000);
  assert.equal(basePay('monthly',6000000,31,31),6200000);
  assert.equal(basePay('monthly',7000000,1,31),233333);
  assert.equal(basePay('monthly',5000000,1,28),166667);
  assert.equal(basePay('monthly',9000000,22,28),6600000);
  assert.equal(basePay('monthly',6000000,0,30),0);
});

test('lương ngày = lương ngày × công (nửa ngày = 0,5)', () => {
  assert.equal(basePay('daily', 250000, 10.5, 28), 2625000);
  assert.equal(basePay('daily', 333333, 0.5, 30), 166667); // 166.666,5 -> làm tròn lên
});

test('thực lĩnh = lương theo công + thưởng − phạt', () => {
  assert.deepEqual(computePay({ salary_type: 'monthly', salary_amount: 6000000, units: 21, days: 28, bonus: 200000, penalty: 50000 }), { base: 4200000, net: 4350000 });
  assert.deepEqual(computePay({ salary_type: 'daily', salary_amount: 200000, units: 1, days: 30, penalty: 500000 }), { base: 200000, net: -300000 });
});

test('sumUnits: cộng công không sai số', () => {
  assert.equal(sumUnits([{ units: 0.1 }, { units: 0.2 }]), 0.3);
  assert.equal(sumUnits([{ units: 1 }, { units: 0.5 }, { units: '0.5' }, { units: 0 }]), 2);
});

test('toCSV: có BOM, bọc ô có dấu phẩy/ngoặc kép', () => {
  const csv = toCSV([{ a: 'Nguyễn, An', b: 'nói "chào"' }], [{ key: 'a', label: 'Tên' }, { key: 'b', label: 'Ghi chú' }]);
  assert.equal(csv, '﻿Tên,Ghi chú\r\n"Nguyễn, An","nói ""chào"""\r\n');
});

import { parseMoney } from '../src/lib/format.js';
import { validateEmployee } from '../src/modules/payroll/logic.js';

test('validateEmployee', () => {
  const ok = validateEmployee({ name: ' An ', salary_type: 'monthly', salary_amount: '6.000.000' }, parseMoney);
  assert.equal(ok.ok, true);
  assert.equal(ok.value.salary_amount, 6000000);
  assert.equal(ok.value.name, 'An');
  const bad = validateEmployee({ name: '', salary_amount: '', phone: 'abc' }, parseMoney);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['name', 'phone', 'salary_amount']);
});

test('nghỉ phép có lương = 1 công, không lương = 0 công', () => {
  assert.equal(ATT_STATUS.leave_paid.units, 1);
  assert.equal(ATT_STATUS.leave.units, 0);
  assert.ok(ATT_ORDER.includes('leave_paid') && ATT_ORDER.includes('leave'));
});


test('Tổng tiền chi trả không trừ nợ của nhân viên khác', () => {
  assert.equal(payrollCashTotal([{net_pay:3483871},{net_pay:'2903226'},{net_pay:-5645161},{net_pay:0}]),6387000);
  assert.equal(payrollCashTotal([]),0);
  assert.equal(payrollCashTotal([{net_pay:-100000}]),0);
});


test('Sửa 10 thành 11 công, chỉ cộng chênh lệch, giữ nguyên số tiền đã trả',()=>{
 const p={snapshot:{work_units:10},net_pay:2000000,paid_amount:2000000,salary_corrections:[{old_units:10,new_units:11,delta_amount:200000}]};
 assert.deepEqual(correctedSalary(p),{units:11,delta:200000,net:2200000,exactNet:2200000});
 assert.equal(p.paid_amount,2000000);
 p.salary_corrections.push({old_units:11,new_units:10.5,delta_amount:-100000});
 assert.deepEqual(correctedSalary(p),{units:10.5,delta:100000,net:2100000,exactNet:2100000});
});


test('checkbox corrections preserve half days and calculate each month separately',()=>{
 const ps=[{employee_id:'a',snapshot:{salary_type:'monthly',salary_amount:3100000}},{employee_id:'b',snapshot:{salary_type:'daily',salary_amount:200000}}];
 const cells=[{employee_id:'a',work_date:'2026-11-20',units:0},{employee_id:'a',work_date:'2026-12-01',units:0.5},{employee_id:'a',work_date:'2026-12-02',units:0},{employee_id:'b',work_date:'2026-12-02',units:1}];
 const changes=[{employee_id:'a',work_date:'2026-11-20',new_units:1},{employee_id:'a',work_date:'2026-12-02',new_units:1},{employee_id:'b',work_date:'2026-12-02',new_units:0}];
 const r=correctionGridTotals(ps,cells,changes);
 assert.equal(r.byEmployee.a.months['2026-12'].units,1.5);
 assert.equal(r.byEmployee.a.delta,203333);
 assert.equal(r.byEmployee.b.delta,-200000);
 assert.equal(r.delta,3333);
});


test('fixed30 corrections round the entire period, legacy corrections still use actual calendar days',()=>{
 const p={employee_id:'a',snapshot:{salary_type:'monthly',salary_amount:7000000,payroll_formula:'fixed30_v1'}};
 const cells=[{employee_id:'a',work_date:'2026-11-30',units:1},{employee_id:'a',work_date:'2026-12-01',units:1},{employee_id:'a',work_date:'2026-12-02',units:0}];
 const changes=[{employee_id:'a',work_date:'2026-12-02',new_units:1}];
 assert.equal(correctionGridTotals([p],cells,changes).delta,233333);
 assert.equal(correctionGridTotals([{...p,snapshot:{...p.snapshot,payroll_formula:undefined}}],cells,changes).delta,225807);
});


test('làm tròn nghìn từng người, kể cả số âm và đúng nửa nghìn',()=>{
 assert.deepEqual([3499999,233333,233500,-233500,-499,0].map(roundedPayrollNet),[3500000,233000,234000,-234000,0,0]);
 assert.equal(payrollCashTotal([{net_pay:233333},{net_pay:233333},{net_pay:-500000}]),466000);
});

test('phiếu làm tròn: correction chỉ ghi chênh tiền phải trả, tiền gốc tham khảo',()=>{
 const p={employee_id:'a',snapshot:{salary_type:'monthly',salary_amount:7000000,work_units:2,net_pay:466667,payroll_formula:'fixed30_v1',payout_rounding:'nearest1000_v1'},net_pay:467000};
 const cells=[{employee_id:'a',work_date:'2026-11-30',units:1},{employee_id:'a',work_date:'2026-12-01',units:1},{employee_id:'a',work_date:'2026-12-02',units:0}];
 assert.equal(correctionGridTotals([p],cells,[{employee_id:'a',work_date:'2026-12-02',new_units:1}]).delta,233000);
 p.salary_corrections=[{old_units:1,new_units:2,delta_amount:233000,exact_delta_amount:233333}];
 assert.deepEqual(correctedSalary(p),{units:3,delta:233000,net:700000,exactNet:700000});
});

import { employeeDirectoryStats } from '../src/modules/payroll/logic.js';
test('staff directory combines current records and open-period payroll; never nets staff debts',()=>{
 const items=[{id:'a',is_active:true},{id:'b',is_active:true},{id:'c',is_active:false}];
 const records=[{employee_id:'a',work_date:'2027-01-02'},{employee_id:'a',work_date:'2027-01-02'},{employee_id:'c',work_date:'2027-01-02'},{employee_id:'b',work_date:'2027-01-01'}];
 const rows=[{employee_id:'a',can_close:true,net_pay:1500,advance_amount:200},{employee_id:'b',can_close:true,net_pay:-3000,advance_amount:400},{employee_id:'c',can_close:false,net_pay:4000,advance_amount:600}];
 assert.deepEqual(employeeDirectoryStats(items,records,rows,'2027-01-02'),{count:3,active:2,recorded:1,payable:2000,advance:600});
 assert.deepEqual(employeeDirectoryStats(items,null,null,'2027-01-02'),{count:3,active:2,recorded:null,payable:null,advance:null});
});

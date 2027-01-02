// Logic thuần cho chấm công & lương (có test ở tests/payroll.test.js).
// Database (payroll_preview) là nơi tính chính thức; phần này cho số hiện ngay và phải KHỚP database.

export const ATT_STATUS = {
  present: { label: 'Đi làm', short: 'X', units: 1, cls: 'bg-emerald-500/15 text-good ring-emerald-500/40' },
  half: { label: 'Nửa ngày', short: '½', units: 0.5, cls: 'bg-sky-500/15 text-cool ring-sky-500/40' },
  absent: { label: 'Nghỉ', short: 'N', units: 0, cls: 'bg-rose-500/12 text-bad ring-rose-500/35' },
  leave_paid: { label: 'Phép có lương', short: 'P', units: 1, cls: 'bg-violet-500/15 text-info ring-violet-500/40' },
  leave: { label: 'Phép 0 lương', short: 'K', units: 0, cls: 'bg-amber-500/15 text-warn ring-amber-500/40' },
};
export const ATT_ORDER = ['present', 'half', 'absent', 'leave_paid', 'leave'];

export const SALARY_TYPES = {
  monthly: { label: 'Lương tháng', unit: '/ tháng' },
  daily: { label: 'Lương ngày', unit: '/ ngày' },
};

/** '2026-02' -> 28 */
export function daysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** '2026-02' -> { from: '2026-02-01', to: '2026-02-28' } */
export function monthRange(ym) {
  return { from: `${ym}-01`, to: `${ym}-${String(daysInMonth(ym)).padStart(2, '0')}` };
}

export function shiftMonth(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** '2026-02' -> 'Tháng 02/2026' */
export function monthLabel(ym) {
  const [y, m] = ym.split('-');
  return `Tháng ${m}/${y}`;
}

/** Tổng công (cộng theo phần trăm để không sai số thực). */
export function sumUnits(records) {
  const h = records.reduce((s, r) => s + Math.round(Number(r.units) * 100), 0);
  return h / 100;
}

/**
 * Lương theo công, làm tròn ĐẾN ĐỒNG Ở BƯỚC CUỐI (giống database, làm tròn .5 lên).
 *   tháng: lương × công ÷ 30 (không phụ thuộc tháng)
 *   ngày : lương × công
 */
const MONTHLY_SALARY_DIVISOR = 30;

export function basePay(salaryType, salaryAmount, units) {
  return payWithDivisor(salaryType, salaryAmount, units, MONTHLY_SALARY_DIVISOR);
}

// Historic closed periods retain their original calendar-month calculation.
function payWithDivisor(salaryType, salaryAmount, units, days) {
  const unitsH = BigInt(Math.round(Number(units) * 100)); // công × 100
  const num = BigInt(salaryAmount) * unitsH;
  const den = salaryType === 'monthly' ? 100n * BigInt(days) : 100n;
  return Number((2n * num + den) / (2n * den));
}

export function computePay({ salary_type, salary_amount, units, days, bonus = 0, penalty = 0 }) {
  const base = basePay(salary_type, salary_amount, units);
  return { base, net: base + Number(bonus) - Number(penalty) };
}

/** Làm tròn đến nghìn gần nhất, dấu âm đối xứng với PostgreSQL round(numeric). */
export function roundedPayrollNet(value) {
  const n=Number(value??0);
  return Math.sign(n)*Math.round(Math.abs(n)/1000)*1000 || 0;
}

/** Tổng tiền thực chi: làm tròn từng nhân viên rồi cộng, không bù nợ giữa người với người. */
export function payrollCashTotal(rows) {
  return rows.reduce((sum, row) => sum + Math.max(0, roundedPayrollNet(row.net_pay)), 0);
}

/** Hiển thị số công sau điều chỉnh, giữ riêng tiền đã trả trên phiếu gốc. */
export function correctedSalary(payout) {
  const changes=payout.salary_corrections??[];
  const unitsH=changes.reduce((s,c)=>s+Math.round(Number(c.new_units)*100)-Math.round(Number(c.old_units)*100),Math.round(Number(payout.snapshot.work_units)*100));
  const delta=changes.reduce((s,c)=>s+Number(c.delta_amount),0);
  const exactNet=Number(payout.snapshot.net_pay??payout.net_pay)+changes.reduce((s,c)=>s+Number(c.exact_delta_amount??c.delta_amount),0);
  return {units:unitsH/100,delta,net:Number(payout.net_pay)+delta,exactNet};
}

/** Exact difference using the formula frozen in each original payout. */
export function correctionGridTotals(payouts,cells,changes) {
  const byEmployee=Object.fromEntries(payouts.map(p=>[p.employee_id,{months:{},delta:0}]));
  const rates=new Map(payouts.map(p=>[p.employee_id,p.snapshot]));
  const map=new Map(changes.map(c=>[c.employee_id+'|'+c.work_date,c.new_units]));
  for(const c of cells){
    const person=byEmployee[c.employee_id];if(!person)continue;
    const ym=c.work_date.slice(0,7),m=person.months[ym]??={oldH:0,newH:0};
    m.oldH+=Math.round(Number(c.units)*100);
    m.newH+=Math.round(Number(map.get(c.employee_id+'|'+c.work_date)??c.units)*100);
  }
  let delta=0;
  for(const [id,person] of Object.entries(byEmployee)){
    const r=rates.get(id);
    const fixed=r.payroll_formula==='fixed30_v1';
    const rounded=r.payout_rounding==='nearest1000_v1';
    let exactNet=rounded?correctedSalary(payouts.find(p=>p.employee_id===id)).exactNet:0;
    let oldH=Object.values(person.months).reduce((sum,m)=>sum+m.oldH,0);
    for(const [ym,m] of Object.entries(person.months).sort(([a],[b])=>a.localeCompare(b))){
      m.units=m.newH/100;
      if(fixed){
        const nextH=oldH+m.newH-m.oldH;
        m.delta=basePay(r.salary_type,r.salary_amount,nextH/100)-basePay(r.salary_type,r.salary_amount,oldH/100);
        oldH=nextH;
      }else{
        m.delta=payWithDivisor(r.salary_type,r.salary_amount,m.units,daysInMonth(ym))-payWithDivisor(r.salary_type,r.salary_amount,m.oldH/100,daysInMonth(ym));
      }
      if(rounded){
        const exactDelta=m.delta;
        m.delta=roundedPayrollNet(exactNet+exactDelta)-roundedPayrollNet(exactNet);
        exactNet+=exactDelta;
      }
      person.delta+=m.delta;
    }
    delta+=person.delta;
  }
  return {byEmployee,delta};
}

/** Chuỗi CSV (có BOM để Excel đọc đúng tiếng Việt). columns: [{ key, label }] */
export function toCSV(rows, columns) {
  const esc = (v) => {
    const s = String(v ?? '');
    return /[",\n;]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const lines = [columns.map((c) => esc(c.label)).join(',')];
  for (const r of rows) lines.push(columns.map((c) => esc(typeof c.value === 'function' ? c.value(r) : r[c.key])).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** Kiểm tra hồ sơ nhân viên. Trả về { ok, errors, value }. */
export function validateEmployee(input, parseMoney) {
  const errors = {};
  const name = String(input.name ?? '').trim();
  const phone = String(input.phone ?? '').trim();
  const position = String(input.position ?? '').trim();
  const note = String(input.note ?? '').trim();
  const salary_type = input.salary_type === 'daily' ? 'daily' : 'monthly';
  const salary_amount = parseMoney(input.salary_amount);

  if (!name) errors.name = 'Vui lòng nhập tên nhân viên';
  else if (name.length > 100) errors.name = 'Tên tối đa 100 ký tự';
  if (phone && (!/^[0-9+ .()-]+$/.test(phone) || phone.length > 20)) errors.phone = 'Số điện thoại chỉ gồm số và dấu cách';
  if (position.length > 60) errors.position = 'Chức vụ tối đa 60 ký tự';
  if (String(input.salary_amount ?? '').trim() === '') errors.salary_amount = 'Vui lòng nhập mức lương';
  else if (salary_amount === null || salary_amount < 0) errors.salary_amount = 'Mức lương phải là số nguyên (đồng)';
  else if (salary_amount > 10_000_000_000) errors.salary_amount = 'Mức lương quá lớn';
  if (note.length > 300) errors.note = 'Ghi chú tối đa 300 ký tự';

  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { name, phone, position, salary_type, salary_amount, note, is_active: input.is_active !== false } : null };
}

/** Directory summary: expected payout for open periods, not a claim of overdue wages. */
export function employeeDirectoryStats(items, records, payrollRows, today) {
  const active=items.filter(e=>e.is_active);
  const ids=new Set(active.map(e=>e.id));
  const recorded=Array.isArray(records)?new Set(records.filter(r=>r.work_date===today&&ids.has(r.employee_id)).map(r=>r.employee_id)).size:null;
  const allIds=new Set(items.map(e=>e.id));
  const open=Array.isArray(payrollRows)?payrollRows.filter(r=>r.can_close&&allIds.has(r.employee_id)):null;
  return {count:items.length,active:active.length,recorded,
    payable:open?open.reduce((s,r)=>s+Math.max(0,roundedPayrollNet(Number(r.net_pay))),0):null,
    advance:open?open.reduce((s,r)=>s+Math.max(0,Number(r.advance_amount)),0):null};
}

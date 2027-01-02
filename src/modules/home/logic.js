// Dashboard calculations only; the existing database report remains the authority.
import { addDays, formatDateStr } from '../../lib/dates.js';

function money(value) {
  const n=Number(value);
  if(value==null || !Number.isSafeInteger(n)) throw new Error('Số liệu báo cáo không hợp lệ');
  return n;
}
export function dashboardStats(report) {
  const s=report.summary;
  return {revenue:money(s.revenue),collected:money(s.collected),expenses:money(s.expenses)+money(s.payroll),
    receivable:report.by_customer.reduce((sum,c)=>sum+Math.max(0,money(c.debt)),0),
    orderCount:money(s.order_count)};
}
export function dashboardWeek(report,today) {
  if(report.granularity!=='day') throw new Error('Khoảng báo cáo không hợp lệ');
  const days=new Map(report.series.map(r=>[r.key,money(r.revenue)]));
  const rows=Array.from({length:7},(_,i)=>{const key=addDays(today,i-6);return {key,label:formatDateStr(key).slice(0,5),revenue:days.get(key)??0};});
  const max=Math.max(1,...rows.map(r=>r.revenue));
  return rows.map(r=>({...r,height:Math.max(0,r.revenue)/max*100}));
}
export function missingAttendanceEmployees(employees,attendance,locks,today) {
  const recorded=new Set(attendance.filter(a=>a.work_date===today).map(a=>a.employee_id));
  const locked=new Set(locks.filter(p=>p.period_end>=today).map(p=>p.employee_id));
  const active=employees.filter(e=>e.is_active);
  return active.filter(e=>!recorded.has(e.id)&&!locked.has(e.id));
}
export function dashboardAttendance(employees,attendance,locks,today) {
  return {active:employees.filter(e=>e.is_active).length,missing:missingAttendanceEmployees(employees,attendance,locks,today).length};
}
export function dashboardPayroll(rows) {
  // Open periods, not an assertion that salary is overdue.
  return rows.filter(r=>r.can_close).length;
}

// Bounded calendar periods; report_overview remains the source of all amounts.
export function dashboardPeriodRows(report, range, group = 'day') {
  if (report.granularity !== 'day') throw new Error('Khoảng báo cáo không hợp lệ');
  const values = new Map(report.series.map(row => [row.key, money(row.revenue)]));
  const days=[];
  for(let key=range.from; key<=range.to; key=addDays(key,1)){
    if(days.length>=31)throw new Error('Khoảng tổng quan quá lớn');
    days.push({key,label:formatDateStr(key).slice(0,5),revenue:values.get(key)??0});
  }
  if(group==='weekday'){
    const week=['T2','T3','T4','T5','T6','T7','CN'].map(label=>({key:label,label,revenue:0}));
    for(const row of days){const day=new Date(row.key+'T00:00:00Z').getUTCDay();week[(day+6)%7].revenue+=row.revenue;}
    return week;
  }
  return days;
}
export function dashboardRanking(rows, metric='revenue') {
  return rows.map(r=>({...r,value:metric==='quantity'?Number(r.quantity):money(r.revenue)}))
    .filter(r=>Number.isFinite(r.value)&&r.value>0).sort((a,b)=>b.value-a.value).slice(0,10);
}
export function dashboardDebt(report) {
  const positive=report.by_customer.filter(c=>money(c.debt)>0);
  return {count:positive.length,total:positive.reduce((sum,c)=>sum+money(c.debt),0)};
}

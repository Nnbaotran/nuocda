import { cached, invalidate, LIST_TTL } from '../../lib/cache.js';
import { db, throwFriendly } from '../../lib/supabase.js';
import { roundedPayrollNet } from './logic.js';
import {invalidateHomeTasks} from '../../lib/home-task-cache.js';


// ---- Nhân viên ----
const EMP_COLS = 'id, name, phone, position, salary_type, salary_amount, note, is_active';

async function fetchListEmployeesFresh() {
  const sb = await db();
  const { data, error } = await sb.from('employees').select(EMP_COLS).order('is_active', { ascending: false }).order('name');
  if (error) throwFriendly(error, 'Không tải được danh sách nhân viên');
  return data;
}
export async function createEmployee(v) {
  invalidate('employees');
  const sb = await db();
  const { error } = await sb.from('employees').insert(v);
  if (error) throwFriendly(error, 'Không thêm được nhân viên');
  invalidate('employees');invalidateHomeTasks('attendance','payroll');
}
export async function updateEmployee(id, v) {
  invalidate('employees');
  const sb = await db();
  const { data, error } = await sb.from('employees').update(v).eq('id', id).select('id').maybeSingle();
  if (error) throwFriendly(error, 'Không lưu được nhân viên');
  if (!data) throw new Error('Bạn không có quyền sửa nhân viên này');
  invalidate('employees');invalidateHomeTasks('attendance','payroll');
}
export async function deleteEmployee(id) {
  invalidate('employees');
  const sb = await db();
  const { error, count } = await sb.from('employees').delete({ count: 'exact' }).eq('id', id);
  if (error) {
    if (error.code === '23503') throw new Error('Nhân viên đã có chấm công/lương nên không xoá được. Hãy chuyển sang "Nghỉ việc".');
    throwFriendly(error, 'Không xoá được nhân viên');
  }
  if (count === 0) throw new Error('Bạn không có quyền xoá nhân viên này');
  invalidate('employees');invalidateHomeTasks('attendance','payroll');
}

// ---- Chấm công ----
export async function listAttendance(from, to) {
  const sb = await db();
  const {data,error}=await sb.rpc('salary_attendance_effective',{p_from:from,p_to:to});
  if(error) throwFriendly(error,'Không tải được bảng chấm công');
  return data??[];
}
/** Ghi (thêm hoặc sửa) nhiều ô chấm công cùng lúc. */
export async function saveAttendance(rows) {
  const sb = await db();
  const { error } = await sb.from('attendance').upsert(rows, { onConflict: 'employee_id,work_date' });
  if (error) throwFriendly(error, 'Không lưu được chấm công');
  invalidateHomeTasks('attendance');
}
export async function clearAttendance(employeeId, workDate) {
  const sb = await db();
  const { error } = await sb.from('attendance').delete().eq('employee_id', employeeId).eq('work_date', workDate);
  if (error) throwFriendly(error, 'Không xoá được ô chấm công');
  invalidateHomeTasks('attendance');
}

// ---- Thưởng / phạt ----
export async function listAdjustments(from, to) {
  const sb = await db();
  const { data, error } = await sb
    .from('salary_adjustments')
    .select('id, employee_id, adj_date, kind, amount, reason, employees(name)')
    .gte('adj_date', from)
    .lte('adj_date', to)
    .order('adj_date');
  if (error) throwFriendly(error, 'Không tải được thưởng/phạt');
  return data;
}
export async function createAdjustment(v) {
  const sb = await db();
  const { error } = await sb.from('salary_adjustments').insert(v);
  if (error) throwFriendly(error, 'Không lưu được thưởng/phạt');
}
export async function deleteAdjustment(id) {
  const sb = await db();
  const { error } = await sb.from('salary_adjustments').delete().eq('id', id);
  if (error) throwFriendly(error, 'Không xoá được thưởng/phạt');
}

// ---- Bảng lương ----
export async function payrollPreview(closeDate) {
  const sb=await db();
  const {data,error}=await sb.rpc('payroll_period_preview_on',{p_cutoff:closeDate});
  if(error) throwFriendly(error,'Không tính được bảng lương');
  return data??[];
}
export async function settlePayroll(closeDate,rows,requestId) {
  const sb=await db();
  const {data,error}=await sb.rpc('settle_salary_period_on',{p_cutoff:closeDate,p_rows:rows.map(r=>({...r,payable_net:roundedPayrollNet(r.net_pay)})),p_request_id:requestId});
  if(error) throwFriendly(error,'Không chốt được lương');
  invalidateHomeTasks('attendance','payroll','schedule');
  return data;
}
export async function recordAdvance(employeeId,amount,requestId,paidOn) {
  const sb=await db();
  const {data,error}=await sb.rpc('record_salary_advance_on',{p_employee_id:employeeId,p_amount:amount,p_request_id:requestId,p_paid_on:paidOn});
  if(error) throwFriendly(error,'Không ghi được ứng lương');
  invalidateHomeTasks('payroll');
  return data;
}
export async function deleteAdvance(id) {
  const sb=await db();
  const {error}=await sb.rpc('delete_salary_advance',{p_id:id});
  if(error) throwFriendly(error,'Không xoá được ứng lương');
  invalidateHomeTasks('payroll');
}
export async function listAdvances(from,to) {
  const sb=await db();
  const {data,error}=await sb.from('salary_advances').select('id,employee_id,paid_on,effective_date,amount,employees(name)').gte('paid_on',from).lte('paid_on',to).order('paid_on',{ascending:false}).order('id');
  if(error) throwFriendly(error,'Không tải được ứng lương');
  return data??[];
}
export async function listSalaryHistory(page=0) {
  const sb=await db();
  const {data,error,count}=await sb.from('salary_batches').select('id,period_month,period_end,paid_on,created_at,voided_at,void_reason,salary_payouts(employee_id,period_start,period_end,snapshot,net_pay,paid_amount,carry_out,salary_corrections(month_start,old_units,new_units,delta_amount,exact_delta_amount,effective_date))',{count:'exact'}).is('history_deleted_at',null).order('created_at',{ascending:false}).order('id',{ascending:false}).range(page*20,page*20+19);
  if(error) throwFriendly(error,'Không tải được lịch sử chốt lương');
  return {rows:data??[],total:count??0};
}
export async function salaryCorrectionCells(batchId) {
  const sb=await db();
  const {data,error}=await sb.rpc('salary_correction_cells',{p_batch_id:batchId});
  if(error) throwFriendly(error,'Không tải được bảng công của phiếu');
  return data??[];
}
export async function correctSalaryDays(batchId,changes,requestId) {
  const sb=await db();
  const {error}=await sb.rpc('correct_salary_days',{p_batch_id:batchId,p_changes:changes,p_request_id:requestId});
  if(error) throwFriendly(error,'Không sửa được ngày công');
  invalidateHomeTasks('attendance','payroll');
}
export async function voidSalaryBatch(id,reason) {
  const sb=await db();
  const {error}=await sb.rpc('void_salary_batch',{p_batch_id:id,p_reason:reason});
  if(error) throwFriendly(error,'Không hủy được phiếu chốt');
  invalidateHomeTasks('attendance','payroll','schedule');
}
export async function deleteVoidedSalaryBatch(id) {
  const sb=await db();
  const {error}=await sb.rpc('delete_voided_salary_batch',{p_batch_id:id});
  if(error) throwFriendly(error,'Không xóa được phiếu đã hủy');
}
export async function salaryLocks(from,to) {
  const sb=await db();
  const {data,error}=await sb.from('salary_payouts').select('employee_id,period_start,period_end,salary_batches!inner(voided_at)').is('salary_batches.voided_at',null).gte('period_end',from);
  if(error) throwFriendly(error,'Không kiểm tra được kỳ đã chốt');
  return data??[];
}

/** Có nhớ tạm 30 giây (xem lib/cache.js). */
export function listEmployees() {
  return cached('employees', LIST_TTL, fetchListEmployeesFresh);
}

async function workspace(name,args){const sb=await db();const {data,error}=await sb.rpc(name,args);if(error)throwFriendly(error,'Không tải được dữ liệu nhân viên');return data;}
export const attendanceWorkspace=(from,to)=>workspace('v8_attendance',{p_from:from,p_to:to});
export const payrollWorkspace=(closeDate,from,to)=>workspace('v8_payroll',{p_cutoff:closeDate,p_from:from,p_to:to});

import {db,throwFriendly} from '../../lib/supabase.js';
async function rpc(name,args={}){const sb=await db();const {data,error}=await sb.rpc(name,args);if(error)throwFriendly(error,'Không xử lý được lịch định kỳ');return data;}
export const getPayrollReminder=()=>rpc('v4_payroll_reminder_get');
export const setPayrollReminder=(day,expected,revision)=>rpc('v4_payroll_reminder_set',{p_day:day,p_expected:expected,p_revision:revision});
export const listRecurring=()=>rpc('v4_recurring_list');
export const saveRecurring=(id,expected,revision,v)=>rpc('v4_recurring_save',{p_id:id,p_expected:expected,p_revision:revision,p_category:v.category,p_amount:v.amount,p_note:v.note,p_start:v.start,p_active:v.active});
export const resolveRecurring=(r,revision,v)=>rpc('v4_recurring_resolve',{p_id:r.id,p_expected:r.revision,p_due:r.next_due,p_revision:revision,p_paid_on:v.date,p_amount:v.amount,p_note:v.note,p_skip:v.skip});

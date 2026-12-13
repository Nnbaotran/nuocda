import {db,throwFriendly} from '../../lib/supabase.js';
import {invalidateHomeTasks} from '../../lib/home-task-cache.js';
async function rpc(name,args={}){const sb=await db();const {data,error}=await sb.rpc(name,args);if(error)throwFriendly(error,'Không xử lý được lịch định kỳ');return data;}
export const getPayrollReminder=()=>rpc('v4_payroll_reminder_get');
export const setPayrollReminder=async(day,expected,revision)=>{const result=await rpc('v4_payroll_reminder_set',{p_day:day,p_expected:expected,p_revision:revision});invalidateHomeTasks('schedule');return result;};
export const listRecurring=()=>rpc('v4_recurring_list');
export const saveRecurring=async(id,expected,revision,v)=>{const result=await rpc('v4_recurring_save',{p_id:id,p_expected:expected,p_revision:revision,p_category:v.category,p_amount:v.amount,p_note:v.note,p_start:v.start,p_active:v.active});invalidateHomeTasks('schedule');return result;};
export const resolveRecurring=async(r,revision,v)=>{const result=await rpc('v4_recurring_resolve',{p_id:r.id,p_expected:r.revision,p_due:r.next_due,p_revision:revision,p_paid_on:v.date,p_amount:v.amount,p_note:v.note,p_skip:v.skip});invalidateHomeTasks('schedule');return result;};

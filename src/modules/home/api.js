import {db,throwFriendly} from '../../lib/supabase.js';
import {currentProfile,verifiedOwnerId} from '../auth/session.js';
import {homeTaskCache} from '../../lib/home-task-cache.js';
import {dashboardAttendance,missingAttendanceEmployees,dashboardPayroll} from './logic.js';
import {todayVN} from '../../lib/dates.js';
async function rpc(name,args,signal){const sb=await db();const query=sb.rpc(name,args);const {data,error}=await (signal?query.abortSignal(signal):query);if(error)throwFriendly(error,'Không tải được Tổng quan');return data;}
function read(kind,day,load,force){
 const owner=currentProfile()?.id;
 return homeTaskCache.read(kind,owner,day,load,{force:force||!verifiedOwnerId(),isCurrent:()=>currentProfile()?.id===owner&&todayVN()===day});
}
export const homeAttendance=(day,force=false)=>read('attendance',day,async()=>{
 const {emps,recs,locks}=await rpc('v8_attendance',{p_from:day,p_to:day});
 const a=dashboardAttendance(emps,recs,locks,day),names=missingAttendanceEmployees(emps,recs,locks,day).slice(0,4).map(e=>e.name);
 return {...a,names};
},force);
export const homePayroll=(day,force=false)=>read('payroll',day,async()=>dashboardPayroll((await rpc('payroll_period_preview_on',{p_cutoff:day}))??[]),force);
export const homeSchedule=(day,force=false)=>read('schedule',day,()=>rpc('v7_home_schedule',{p_day:day}),force);
export const homeWeek=(day,signal)=>rpc('v9_home_week',{p_day:day},signal);
export const nextHomeTaskDelay=day=>homeTaskCache.nextDelay(currentProfile()?.id,day);

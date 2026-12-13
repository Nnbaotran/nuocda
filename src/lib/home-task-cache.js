// Dashboard reminders only; never used to authorize or calculate a transaction.
import {createReminderRead} from './reminder-read.js';
export const TASK_TTL=30*60*1000;
export function createHomeTaskCache({now=()=>Date.now()}={}){
 const readers={attendance:createReminderRead({ttl:Infinity,now}),payroll:createReminderRead({ttl:TASK_TTL,now}),schedule:createReminderRead({ttl:TASK_TTL,now})};
 return {
  invalidate(...kinds){for(const k of kinds)readers[k]?.invalidate();},
  clear(){for(const reader of Object.values(readers))reader.invalidate();},
  nextDelay(owner,day){const key=owner+':'+day;const delays=['payroll','schedule'].map(k=>readers[k].remaining(key)).filter(ms=>ms>0);return Math.min(TASK_TTL,...delays);},
  async read(kind,owner,day,load,{force=false,isCurrent=()=>true}={}){
   if(!owner||!readers[kind])throw Error('Phiên không hợp lệ');
   const rows=await readers[kind].read(owner+':'+day,async()=>[await load()],{force,isCurrent});
   if(rows.length!==1)throw Error('Dữ liệu nhắc đã thay đổi. Bấm làm mới.');
   return rows[0];
  }
 };
}
export const homeTaskCache=createHomeTaskCache();
export const invalidateHomeTasks=(...kinds)=>homeTaskCache.invalidate(...kinds);

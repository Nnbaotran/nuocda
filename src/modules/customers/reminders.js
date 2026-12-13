import { db, throwFriendly } from '../../lib/supabase.js';
import { currentProfile, verifiedOwnerId } from '../auth/session.js';
import { invalidatePrefix } from '../../lib/cache.js';
import {todayVN} from '../../lib/dates.js';
import {createReminderRead} from '../../lib/reminder-read.js';
// Refresh on business events, date/session change, or manual refresh.
const reader=createReminderRead({ttl:Infinity});
export function invalidateDebtReminders(){reader.invalidate();invalidatePrefix('balance:');}
export function notifyDebtChanged(){invalidateDebtReminders();window.dispatchEvent(new Event('debt-reminders-change'));}
export function listDueReminders({force=false}={}){
 const owner=currentProfile()?.id,day=todayVN();
 // Before profile verification, only use an authoritative request, not a stored result.
 return reader.read(owner?owner+':'+day:null,async()=>{
  const sb=await db();const {data,error}=await sb.rpc('due_debt_reminders');
  if(error)throwFriendly(error,'Không tải được thông báo công nợ');return data??[];
 },{force:force||!verifiedOwnerId(),isCurrent:()=>currentProfile()?.id===owner&&todayVN()===day});
}

import { db, throwFriendly } from '../../lib/supabase.js';
async function rpc(name,args){const sb=await db();const {data,error}=await sb.rpc(name,args);if(error)throwFriendly(error,'Không xử lý được sổ quỹ');return data;}
export const cashOverview=(from,to,page)=>rpc('cashbook_overview',{p_from:from,p_to:to,p_page:page});
export const setOpening=(date,cash,bank)=>rpc('cashbook_set_opening',{p_start:date,p_cash:cash,p_bank:bank});
export const classify=(r,account)=>rpc('cashbook_classify',{p_kind:r.kind,p_id:r.source_id,p_date:r.event_date,p_amount:r.amount,p_account:account});
export const addMovement=(id,date,kind,account,amount,note)=>rpc('cashbook_add',{p_id:id,p_date:date,p_kind:kind,p_account:account,p_amount:amount,p_note:note});
export const voidMovement=(id,reason)=>rpc('cashbook_void',{p_id:id,p_reason:reason});

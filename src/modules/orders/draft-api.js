import { db,throwFriendly } from '../../lib/supabase.js';
import { notifyDebtChanged } from '../customers/reminders.js';
async function rpc(name,args){const sb=await db();const {data,error}=await sb.rpc(name,args);if(error)throwFriendly(error,'Không xử lý được đơn nháp');return data;}
export const getDraft=id=>rpc('order_draft_get',{p_customer:id});
export const listDrafts=()=>rpc('order_draft_list',{});
export const saveDraft=(id,expected,revision,items,note)=>rpc('order_draft_save',{p_customer:id,p_expected:expected,p_revision:revision,p_items:items,p_note:note});
export const discardDraft=(id,expected)=>rpc('order_draft_discard',{p_customer:id,p_expected:expected});
export async function createOnce(id,expected,request,{items,paid,note,orderDate}){
 const result=await rpc('create_order_once',{p_request:request,p_customer:id,p_expected:expected,p_items:items,p_paid:paid,p_note:note,p_order_date:orderDate});notifyDebtChanged();return result;
}

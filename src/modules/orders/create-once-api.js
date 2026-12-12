import { db,throwFriendly } from '../../lib/supabase.js';
import { notifyDebtChanged } from '../customers/reminders.js';
async function rpc(name,args){const sb=await db();const {data,error}=await sb.rpc(name,args);if(error)throwFriendly(error,'Không lưu được đơn hàng');return data;}
export async function createOnce(id,request,{items,paid,note,orderDate}){
 const result=await rpc('create_order_once',{p_request:request,p_customer:id,p_expected:null,p_items:items,p_paid:paid,p_note:note,p_order_date:orderDate});notifyDebtChanged();return result;
}

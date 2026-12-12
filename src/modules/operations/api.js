import {db,throwFriendly} from '../../lib/supabase.js';
async function rpc(name,args){const sb=await db();const {data,error}=await sb.rpc(name,args);if(error)throwFriendly(error,'Không xử lý được sản xuất / giao hàng');return data;}
export const operationsDay=day=>rpc('v5_day',{p_day:day});
export const saveProduction=(id,old,rev,day,product,produced,waste,note)=>rpc('v5_production_save',{p_id:id,p_expected:old,p_revision:rev,p_day:day,p_product:product,p_produced:produced,p_waste:waste,p_note:note});
export const createTrip=(id,rev,day,driver,vehicle,note,orders)=>rpc('v5_trip_create',{p_id:id,p_revision:rev,p_day:day,p_driver:driver,p_vehicle:vehicle,p_note:note,p_orders:orders});
export const tripStatus=(t,rev,status)=>rpc('v5_trip_status',{p_id:t.id,p_expected:t.revision,p_revision:rev,p_status:status});

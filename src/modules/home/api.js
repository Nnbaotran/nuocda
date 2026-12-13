import {db,throwFriendly} from '../../lib/supabase.js';
async function rpc(name,day){const sb=await db();const {data,error}=await sb.rpc(name,{p_day:day});if(error)throwFriendly(error,'Không tải được Tổng quan');return data;}
export const homeTasks=day=>rpc('v7_home_tasks',day);
export const homeSchedule=day=>rpc('v7_home_schedule',day);

export const homeWeek=day=>rpc('v9_home_week',day);

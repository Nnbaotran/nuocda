-- Remove unused operations module. Abort if any production/delivery data exists.
lock table public.production_days,public.delivery_trips,public.delivery_trip_orders in access exclusive mode;
do $$ begin if exists(select 1 from public.production_days) or exists(select 1 from public.delivery_trips) or exists(select 1 from public.delivery_trip_orders) then raise exception 'Operations data exists; retirement aborted';end if;end $$;
CREATE OR REPLACE FUNCTION public.v6_backup_snapshot()
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare payload jsonb; result text;
begin
 perform public._require_owner();
 select jsonb_build_object('profiles',coalesce((select jsonb_agg(to_jsonb(x)) from public.profiles x),'[]'::jsonb),
'products',coalesce((select jsonb_agg(to_jsonb(x)) from public.products x),'[]'::jsonb),
'employees',coalesce((select jsonb_agg(to_jsonb(x)) from public.employees x),'[]'::jsonb),
'customers',coalesce((select jsonb_agg(to_jsonb(x)) from public.customers x),'[]'::jsonb),
'customer_prices',coalesce((select jsonb_agg(to_jsonb(x)) from public.customer_prices x),'[]'::jsonb),
'orders',coalesce((select jsonb_agg(to_jsonb(x)) from public.orders x),'[]'::jsonb),
'order_items',coalesce((select jsonb_agg(to_jsonb(x)) from public.order_items x),'[]'::jsonb),
'payments',coalesce((select jsonb_agg(to_jsonb(x)) from public.payments x),'[]'::jsonb),
'expenses',coalesce((select jsonb_agg(to_jsonb(x)) from public.expenses x),'[]'::jsonb),
'attendance',coalesce((select jsonb_agg(to_jsonb(x)) from public.attendance x),'[]'::jsonb),
'payroll',coalesce((select jsonb_agg(to_jsonb(x)) from public.payroll x),'[]'::jsonb),
'salary_adjustments',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_adjustments x),'[]'::jsonb),
'salary_advances',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_advances x),'[]'::jsonb),
'salary_batches',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_batches x),'[]'::jsonb),
'salary_payouts',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_payouts x),'[]'::jsonb),
'salary_corrections',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_corrections x),'[]'::jsonb),
'salary_correction_days',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_correction_days x),'[]'::jsonb),
'salary_correction_requests',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_correction_requests x),'[]'::jsonb),
'cash_opening',coalesce((select jsonb_agg(to_jsonb(x)) from public.cash_opening x),'[]'::jsonb),
'cash_allocations',coalesce((select jsonb_agg(to_jsonb(x)) from public.cash_allocations x),'[]'::jsonb),
'cash_manual',coalesce((select jsonb_agg(to_jsonb(x)) from public.cash_manual x),'[]'::jsonb),
'order_drafts',coalesce((select jsonb_agg(to_jsonb(x)) from public.order_drafts x),'[]'::jsonb),
'order_draft_revisions',coalesce((select jsonb_agg(to_jsonb(x)) from public.order_draft_revisions x),'[]'::jsonb),
'order_create_requests',coalesce((select jsonb_agg(to_jsonb(x)) from public.order_create_requests x),'[]'::jsonb),
'payroll_reminder_config',coalesce((select jsonb_agg(to_jsonb(x)) from public.payroll_reminder_config x),'[]'::jsonb),
'recurring_expenses',coalesce((select jsonb_agg(to_jsonb(x)) from public.recurring_expenses x),'[]'::jsonb),
'recurring_expense_occurrences',coalesce((select jsonb_agg(to_jsonb(x)) from public.recurring_expense_occurrences x),'[]'::jsonb),
'production_days','[]'::jsonb,
'delivery_trips','[]'::jsonb,
'delivery_trip_orders','[]'::jsonb,
'audit_logs',coalesce((select jsonb_agg(to_jsonb(x)) from public.audit_logs x),'[]'::jsonb)) into payload;
 result:=jsonb_build_object('format','lexuan-data-v1','created_at',now(),'tables',payload,'counts',(select jsonb_object_agg(k,jsonb_array_length(v)) from jsonb_each(payload) e(k,v)))::text;
 if octet_length(result)>16777216 then raise exception 'Dữ liệu vượt 16 MiB; cần sao lưu bằng công cụ quản trị PostgreSQL';end if;
 return result;
end $function$;
drop function public.v5_day(date),public.v5_production_save(uuid,uuid,uuid,date,uuid,numeric,numeric,text),public.v5_trip_create(uuid,uuid,date,text,text,text,uuid[]),public.v5_trip_status(uuid,uuid,uuid,text);
drop table public.delivery_trip_orders,public.delivery_trips,public.production_days;
create function public.customer_debt_workspace(p_customer_id uuid,p_from date,p_to date) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare l jsonb;s jsonb;n bigint;t numeric;
begin
 if not public.is_owner() then raise exception 'Không có quyền truy cập' using errcode='42501';end if;
 l:=public.customer_ledger(p_customer_id,p_from,p_to);
 with selected as (
 select id,total from public.orders where customer_id=p_customer_id and status='active'
 and (p_from is null or order_date>=p_from::timestamp at time zone 'Asia/Ho_Chi_Minh')
 and (p_to is null or order_date<(p_to+1)::timestamp at time zone 'Asia/Ho_Chi_Minh')
 ), grouped as (
 select i.product_id,i.product_name,i.unit,sum(i.quantity) quantity,sum(i.line_total) total
 from public.order_items i join selected o on o.id=i.order_id group by i.product_id,i.product_name,i.unit
 )
 select coalesce((select jsonb_agg(to_jsonb(g) order by g.product_name,g.unit,g.product_id) from grouped g),'[]'::jsonb),count(*),coalesce(sum(total),0)
 into s,n,t from selected;
 return l||jsonb_build_object('products',s,'order_count',n,'sales_total',t);
end $$;
-- Date-only edit; canonical owner gate and audit, no item re-pricing or payment mutation.
create function public.change_order_day(p_order_id uuid,p_expected_date timestamptz,p_day date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype; before_snapshot jsonb; new_date timestamptz;
begin
 perform public._require_owner();
 if p_day is null or p_day<date '2000-01-01' or p_day>(now() at time zone 'Asia/Ho_Chi_Minh')::date or p_expected_date is null then raise exception 'Ngày lập đơn không hợp lệ';end if;
 select * into o from public.orders where id=p_order_id for update;
 if not found then raise exception 'Không tìm thấy đơn hàng';end if;
 if o.status<>'active' then raise exception 'Đơn đã huỷ, không sửa được';end if;
 if o.order_date is distinct from p_expected_date then raise exception 'Ngày đơn đã thay đổi. Tải lại';end if;
 new_date:=(p_day+(o.order_date at time zone 'Asia/Ho_Chi_Minh')::time) at time zone 'Asia/Ho_Chi_Minh';
 if new_date>now()+interval '5 minutes' then raise exception 'Ngày giờ đơn không được ở tương lai';end if;
 if new_date<>o.order_date then
 before_snapshot:=public._order_snapshot(o.id);
 update public.orders set order_date=new_date where id=o.id;
 insert into public.audit_logs(entity,entity_id,action,changes) values('order',o.id,'update',jsonb_build_object('before',before_snapshot,'after',public._order_snapshot(o.id)));
 end if;
 return jsonb_build_object('id',o.id,'code',o.code,'order_date',new_date);
end $$;
revoke all on function public.customer_debt_workspace(uuid,date,date),public.change_order_day(uuid,timestamptz,date) from public,anon,service_role;
grant execute on function public.customer_debt_workspace(uuid,date,date),public.change_order_day(uuid,timestamptz,date) to authenticated;
notify pgrst,'reload schema';

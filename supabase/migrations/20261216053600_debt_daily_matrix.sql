-- Extend the existing read-only debt workspace, not an extra query per PDF.
create or replace function public.customer_debt_workspace(p_customer_id uuid,p_from date,p_to date) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare l jsonb;s jsonb;n bigint;t numeric; daily jsonb;
begin
 if not public.is_owner() then raise exception 'Không có quyền truy cập' using errcode='42501';end if;
 l:=public.customer_ledger(p_customer_id,p_from,p_to);
 with selected as (
 select id,total,(order_date at time zone 'Asia/Ho_Chi_Minh')::date sale_day from public.orders where customer_id=p_customer_id and status='active'
 and (p_from is null or order_date>=p_from::timestamp at time zone 'Asia/Ho_Chi_Minh')
 and (p_to is null or order_date<(p_to+1)::timestamp at time zone 'Asia/Ho_Chi_Minh')
 ), details as (
 select o.sale_day,i.product_id,i.product_name,i.unit,i.unit_price,sum(i.quantity) quantity,sum(i.line_total) total
 from public.order_items i join selected o on o.id=i.order_id group by o.sale_day,i.product_id,i.product_name,i.unit,i.unit_price
 ), grouped as (
 select product_id,product_name,unit,sum(quantity) quantity,sum(total) total from details group by product_id,product_name,unit
 )
 select coalesce((select jsonb_agg(to_jsonb(g) order by g.product_name,g.unit,g.product_id) from grouped g),'[]'::jsonb),
 count(*),coalesce(sum(total),0),
 coalesce((select jsonb_agg(to_jsonb(d) order by d.sale_day,d.product_name,d.unit,d.product_id,d.unit_price) from details d),'[]'::jsonb)
 into s,n,t,daily from selected;
 return l||jsonb_build_object('products',s,'order_count',n,'sales_total',t,'daily',daily);
end $$;
revoke all on function public.customer_debt_workspace(uuid,date,date) from public,anon,service_role;
grant execute on function public.customer_debt_workspace(uuid,date,date) to authenticated;
notify pgrst,'reload schema';

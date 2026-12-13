-- V9: seven-day revenue only, no unused customer/product/expense/payroll calculations.
create function public.v9_home_week(p_day date) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'Không có quyền truy cập' using errcode='42501';end if;
 if p_day is null or p_day<date '2000-01-07' or p_day>(now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Ngày không hợp lệ';end if;
 return jsonb_build_object('granularity','day','series',coalesce((
  with daily as (
   select (o.order_date at time zone 'Asia/Ho_Chi_Minh')::date as sale_day,sum(o.total) revenue
   from public.orders o where o.status='active'
   and o.order_date >= (p_day-6)::timestamp at time zone 'Asia/Ho_Chi_Minh'
   and o.order_date < (p_day+1)::timestamp at time zone 'Asia/Ho_Chi_Minh'
   group by 1
  )
  select jsonb_agg(jsonb_build_object('key',p_day-6+g.i,'revenue',coalesce(d.revenue,0)) order by g.i)
  from generate_series(0,6) g(i) left join daily d on d.sale_day=p_day-6+g.i
 ),'[]'::jsonb));
end $$;
revoke all on function public.v9_home_week(date) from public,anon,service_role;
grant execute on function public.v9_home_week(date) to authenticated;
notify pgrst,'reload schema';

-- V7: one read-only workspace round trip; invoker preserves existing grants and RLS.
create function public.v7_customer_workspace(p_id uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare c jsonb;
begin
 if not public.is_owner() then raise exception 'Không có quyền truy cập' using errcode='42501';end if;
 select to_jsonb(x) into c from (select id,name,phone,address,note,is_active,created_at,opening_debt,opening_debt_date,reminder_days from public.customers where id=p_id)x;
 if c is null then raise exception 'Không tìm thấy hồ sơ khách';end if;
 return jsonb_build_object('customer',c,
 'products',coalesce((select jsonb_agg(to_jsonb(p) order by p.is_active desc,p.name) from (select id,sku,name,unit,price,note,is_active,updated_at from public.products)p),'[]'::jsonb),
 'prices',coalesce((select jsonb_agg(to_jsonb(q)) from (select product_id,price,visible_in_pos from public.customer_prices where customer_id=p_id)q),'[]'::jsonb));
end $$;
revoke all on function public.v7_customer_workspace(uuid) from public,anon,service_role;
grant execute on function public.v7_customer_workspace(uuid) to authenticated;
notify pgrst,'reload schema';

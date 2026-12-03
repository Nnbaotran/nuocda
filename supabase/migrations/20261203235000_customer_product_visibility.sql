alter table public.customer_prices add column if not exists visible_in_pos boolean not null default true;
create or replace function public.set_customer_product_visibility(p_customer_id uuid,p_product_id uuid,p_visible boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ được sửa cấu hình' using errcode='42501'; end if;
 if p_visible is null then raise exception 'Trạng thái không hợp lệ'; end if;
 insert into public.customer_prices(customer_id,product_id,price,visible_in_pos)
 select p_customer_id,p.id,p.price,p_visible from public.products p where p.id=p_product_id
 on conflict(customer_id,product_id) do update set visible_in_pos=excluded.visible_in_pos;
 if not found then raise exception 'Không tìm thấy sản phẩm'; end if;
end $$;
revoke all on function public.set_customer_product_visibility(uuid,uuid,boolean) from public,anon;
grant execute on function public.set_customer_product_visibility(uuid,uuid,boolean) to authenticated;

-- Guard against resurrecting a discarded or converted draft through delayed retries.
create table public.order_draft_revisions(revision uuid primary key,created_at timestamptz not null default now());
alter table public.order_draft_revisions enable row level security;
revoke all on public.order_draft_revisions from public,anon,authenticated,service_role;
insert into public.order_draft_revisions(revision) select revision from public.order_drafts;
create or replace function public.order_draft_save(p_customer uuid,p_expected uuid,p_revision uuid,p_items jsonb,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d public.order_drafts%rowtype; checked jsonb; total numeric;
begin
 perform public._require_owner();
 if p_customer is null or p_revision is null or p_revision=p_expected or length(coalesce(p_note,''))>500 then raise exception 'Đơn nháp không hợp lệ';end if;
 perform pg_advisory_xact_lock(hashtextextended('order_draft:'||p_customer::text,0));
 select * into d from public.order_drafts where customer_id=p_customer;
 if found and d.revision=p_revision then
  if d.items=p_items and d.note=trim(coalesce(p_note,'')) then return to_jsonb(d)-'updated_by';end if;
  raise exception 'Mã lưu nháp đã được sử dụng';
 end if;
 if exists(select 1 from public.order_draft_revisions where revision=p_revision) then raise exception 'Mã lưu nháp đã hết hiệu lực. Tải lại.';end if;
 if d.revision is distinct from p_expected then raise exception 'Đơn nháp đã thay đổi trên thiết bị khác. Tải lại.';end if;
 if not exists(select 1 from public.customers where id=p_customer and is_active) then raise exception 'Khách không còn giao dịch';end if;
 select jsonb_agg(jsonb_build_object('product_id',x.product_id,'quantity',x.quantity,'unit_price',x.unit_price) order by x."position"),sum(x.line_total) into checked,total from public._prepare_order_items(p_customer,p_items) x;
 if total is null or total>1000000000000 then raise exception 'Tổng đơn không hợp lệ';end if;
 if checked is distinct from p_items then raise exception 'Dòng hàng nháp không hợp lệ';end if;
 insert into public.order_draft_revisions(revision) values(p_revision);
 insert into public.order_drafts(customer_id,revision,items,note,updated_by) values(p_customer,p_revision,checked,trim(coalesce(p_note,'')),auth.uid())
 on conflict(customer_id) do update set revision=excluded.revision,items=excluded.items,note=excluded.note,updated_at=now(),updated_by=excluded.updated_by
 returning * into d;
 return to_jsonb(d)-'updated_by';
end $$;

revoke all on function public.order_draft_save(uuid,uuid,uuid,jsonb,text) from public,anon,service_role;
grant execute on function public.order_draft_save(uuid,uuid,uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';

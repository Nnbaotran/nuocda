-- V3 drafts: no financial effects until atomic conversion.
create table public.order_drafts (
 customer_id uuid primary key references public.customers(id) on delete cascade,
 revision uuid not null, items jsonb not null, note text not null default '',
 updated_at timestamptz not null default now(), updated_by uuid not null
);
create table public.order_create_requests (
 request_id uuid primary key, actor uuid not null, payload jsonb not null,
 result jsonb not null, created_at timestamptz not null default now()
);
alter table public.order_drafts enable row level security;
alter table public.order_create_requests enable row level security;
revoke all on public.order_drafts,public.order_create_requests from public,anon,authenticated,service_role;

create function public.order_draft_get(p_customer uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin perform public._require_owner();
 return (select to_jsonb(d)-'updated_by' from public.order_drafts d where d.customer_id=p_customer);
end $$;
create function public.order_draft_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin perform public._require_owner();
 return coalesce((select jsonb_agg(jsonb_build_object('customer_id',d.customer_id,'name',c.name,'revision',d.revision,'updated_at',d.updated_at,'count',jsonb_array_length(d.items),'is_active',c.is_active) order by d.updated_at desc,d.customer_id) from public.order_drafts d join public.customers c on c.id=d.customer_id),'[]'::jsonb);
end $$;
create function public.order_draft_save(p_customer uuid,p_expected uuid,p_revision uuid,p_items jsonb,p_note text) returns jsonb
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
 if d.revision is distinct from p_expected then raise exception 'Đơn nháp đã thay đổi trên thiết bị khác. Tải lại.';end if;
 if not exists(select 1 from public.customers where id=p_customer and is_active) then raise exception 'Khách không còn giao dịch';end if;
 select jsonb_agg(jsonb_build_object('product_id',x.product_id,'quantity',x.quantity,'unit_price',x.unit_price) order by x."position"),sum(x.line_total) into checked,total from public._prepare_order_items(p_customer,p_items) x;
 if total is null or total>1000000000000 then raise exception 'Tổng đơn không hợp lệ';end if;
 if checked is distinct from p_items then raise exception 'Dòng hàng nháp không hợp lệ';end if;
 insert into public.order_drafts(customer_id,revision,items,note,updated_by) values(p_customer,p_revision,checked,trim(coalesce(p_note,'')),auth.uid())
 on conflict(customer_id) do update set revision=excluded.revision,items=excluded.items,note=excluded.note,updated_at=now(),updated_by=excluded.updated_by
 returning * into d;
 return to_jsonb(d)-'updated_by';
end $$;
create function public.order_draft_discard(p_customer uuid,p_expected uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
 perform public._require_owner();
 if p_customer is null or p_expected is null then raise exception 'Thiếu thông tin đơn nháp';end if;
 perform pg_advisory_xact_lock(hashtextextended('order_draft:'||p_customer::text,0));
 select revision into v from public.order_drafts where customer_id=p_customer;
 if not found then return;end if;
 if v is distinct from p_expected then raise exception 'Đơn nháp đã thay đổi. Tải lại.';end if;
 delete from public.order_drafts where customer_id=p_customer;
end $$;
create function public.create_order_once(p_request uuid,p_customer uuid,p_expected uuid,p_items jsonb,p_paid bigint,p_note text,p_order_date timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old public.order_create_requests%rowtype; v uuid; payload jsonb; result jsonb;
begin
 perform public._require_owner();
 if p_request is null or p_customer is null or p_order_date is null then raise exception 'Thiếu mã yêu cầu hoặc ngày đơn';end if;
 payload:=jsonb_build_object('customer',p_customer,'expected',p_expected,'items',p_items,'paid',p_paid,'note',coalesce(p_note,''),'date',p_order_date);
 perform pg_advisory_xact_lock(hashtextextended('order_request:'||p_request::text,0));
 select * into old from public.order_create_requests where request_id=p_request;
 if found then
  if old.actor is distinct from auth.uid() or old.payload is distinct from payload then raise exception 'Yêu cầu lưu đã được sử dụng. Kiểm tra đơn hàng trước khi thử lại.';end if;
  return old.result;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('order_draft:'||p_customer::text,0));
 select revision into v from public.order_drafts where customer_id=p_customer;
 if v is distinct from p_expected then raise exception 'Đơn nháp đã thay đổi. Tải lại trước khi lưu.';end if;
 result:=public.create_order(p_customer,p_items,p_paid,p_note,p_order_date);
 insert into public.order_create_requests(request_id,actor,payload,result) values(p_request,auth.uid(),payload,result);
 if p_expected is not null then delete from public.order_drafts where customer_id=p_customer and revision=p_expected;end if;
 return result;
end $$;
revoke all on function public.order_draft_get(uuid),public.order_draft_list(),public.order_draft_save(uuid,uuid,uuid,jsonb,text),public.order_draft_discard(uuid,uuid),public.create_order_once(uuid,uuid,uuid,jsonb,bigint,text,timestamptz) from public,anon,service_role;
grant execute on function public.order_draft_get(uuid),public.order_draft_list(),public.order_draft_save(uuid,uuid,uuid,jsonb,text),public.order_draft_discard(uuid,uuid),public.create_order_once(uuid,uuid,uuid,jsonb,bigint,text,timestamptz) to authenticated;
notify pgrst,'reload schema';

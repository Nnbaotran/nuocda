-- V5 operations are independent of monetary writers. Quantity is per product and unit.
create table public.production_days(
 id uuid primary key, work_date date not null, product_id uuid not null references public.products(id) on delete restrict,
 product_name text not null, unit text not null, produced numeric(14,3) not null check(produced>=0),
 waste numeric(14,3) not null check(waste>=0 and waste<=produced), note text not null check(length(note)<=300),
 revision uuid not null, updated_by uuid not null, updated_at timestamptz not null default now(),
 unique(work_date,product_id)
);
create table public.delivery_trips(
 id uuid primary key, trip_date date not null, driver text not null check(length(trim(driver)) between 1 and 100),
 vehicle text not null check(length(vehicle)<=100), note text not null check(length(note)<=300),
 status text not null default 'planned' check(status in ('planned','on_route','delivered','cancelled')),
 revision uuid not null, created_by uuid not null, updated_at timestamptz not null default now()
);
create table public.delivery_trip_orders(
 trip_id uuid not null references public.delivery_trips(id) on delete restrict,
 order_id uuid not null, code text not null, customer_name text not null,
 released_at timestamptz, primary key(trip_id,order_id)
);
create unique index delivery_order_single_active on public.delivery_trip_orders(order_id) where released_at is null;
create index delivery_trips_date_idx on public.delivery_trips(trip_date);
alter table public.production_days enable row level security;
alter table public.delivery_trips enable row level security;
alter table public.delivery_trip_orders enable row level security;
revoke all on public.production_days,public.delivery_trips,public.delivery_trip_orders from public,anon,authenticated,service_role;
create function public.v5_day(p_day date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform public._require_owner();
 if p_day is null or p_day<date '2000-01-01' or p_day>(now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Ngày không hợp lệ';end if;
 return jsonb_build_object(
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'unit',p.unit) order by p.name,p.id) from public.products p where p.is_active),'[]'::jsonb),
 'production',coalesce((select jsonb_agg(to_jsonb(x)-'updated_by' order by x.product_name,x.id) from public.production_days x where x.work_date=p_day),'[]'::jsonb),
 'sales',coalesce((select jsonb_agg(to_jsonb(s) order by s.product_name,s.unit) from (select i.product_id,i.product_name,i.unit,sum(i.quantity) quantity from public.order_items i join public.orders o on o.id=i.order_id where o.status='active' and o.order_date>=p_day::timestamp at time zone 'Asia/Ho_Chi_Minh' and o.order_date<(p_day+1)::timestamp at time zone 'Asia/Ho_Chi_Minh' group by i.product_id,i.product_name,i.unit) s),'[]'::jsonb),
 'available',coalesce((select jsonb_agg(to_jsonb(a) order by a.code,a.id) from (select o.id,o.code,c.name customer_name,c.address from public.orders o join public.customers c on c.id=o.customer_id where o.status='active' and o.order_date>=p_day::timestamp at time zone 'Asia/Ho_Chi_Minh' and o.order_date<(p_day+1)::timestamp at time zone 'Asia/Ho_Chi_Minh' and not exists(select 1 from public.delivery_trip_orders t where t.order_id=o.id and t.released_at is null)) a),'[]'::jsonb),
 'trips',coalesce((select jsonb_agg((to_jsonb(t)-'created_by')||jsonb_build_object('orders',coalesce((select jsonb_agg(jsonb_build_object('id',l.order_id,'code',l.code,'customer_name',l.customer_name,'order_status',coalesce(o.status,'missing')) order by l.code,l.order_id) from public.delivery_trip_orders l left join public.orders o on o.id=l.order_id where l.trip_id=t.id),'[]'::jsonb)) order by t.updated_at desc,t.id) from public.delivery_trips t where t.trip_date=p_day),'[]'::jsonb));
end $$;
create function public.v5_production_save(p_id uuid,p_expected uuid,p_revision uuid,p_day date,p_product uuid,p_produced numeric,p_waste numeric,p_note text) returns void
language plpgsql security definer set search_path='' as $$
declare r public.production_days%rowtype; p public.products%rowtype;
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421936);
 if p_id is null or p_revision is null or p_revision=p_expected or p_day is null or p_day<date '2000-01-01' or p_day>(now() at time zone 'Asia/Ho_Chi_Minh')::date or p_product is null or p_produced is null or p_waste is null or p_produced not between 0 and 100000000 or p_waste not between 0 and p_produced or round(p_produced,3)<>p_produced or round(p_waste,3)<>p_waste or p_note is null or length(p_note)>300 then raise exception 'Sản lượng hoặc hao hụt không hợp lệ';end if;
 select * into r from public.production_days where work_date=p_day and product_id=p_product;
 if r.id is not null and r.id=p_id and r.revision=p_revision and (r.produced,r.waste,r.note) is not distinct from (p_produced,p_waste,trim(p_note)) then return;end if;
 if r.revision is distinct from p_expected or (r.id is not null and r.id<>p_id) then raise exception 'Sản lượng đã thay đổi. Tải lại';end if;
 if r.id is null then
  select * into p from public.products where id=p_product and is_active;
  if not found then raise exception 'Sản phẩm không còn hoạt động';end if;
  insert into public.production_days(id,work_date,product_id,product_name,unit,produced,waste,note,revision,updated_by) values(p_id,p_day,p_product,p.name,p.unit,p_produced,p_waste,trim(p_note),p_revision,auth.uid());
 else
  update public.production_days set produced=p_produced,waste=p_waste,note=trim(p_note),revision=p_revision,updated_by=auth.uid(),updated_at=now() where id=p_id;
 end if;
 insert into public.audit_logs(entity,entity_id,action,changes) values('production',p_id,'save',jsonb_build_object('before',to_jsonb(r),'produced',p_produced,'waste',p_waste,'date',p_day,'actor',auth.uid()));
end $$;
create function public.v5_trip_create(p_id uuid,p_revision uuid,p_day date,p_driver text,p_vehicle text,p_note text,p_orders uuid[]) returns void
language plpgsql security definer set search_path='' as $$
declare t public.delivery_trips%rowtype; n int; old_ids uuid[];
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421936);
 if p_id is null or p_revision is null or p_day is null or p_day<date '2000-01-01' or p_day>(now() at time zone 'Asia/Ho_Chi_Minh')::date or p_driver is null or length(trim(p_driver)) not between 1 and 100 or p_vehicle is null or length(p_vehicle)>100 or p_note is null or length(p_note)>300 or p_orders is null or cardinality(p_orders) not between 1 and 100 or array_position(p_orders,null) is not null then raise exception 'Thông tin chuyến giao không hợp lệ';end if;
 select * into t from public.delivery_trips where id=p_id;
 if found then
  select array_agg(order_id order by order_id) into old_ids from public.delivery_trip_orders where trip_id=p_id;
  if t.revision=p_revision and (t.trip_date,t.driver,t.vehicle,t.note) is not distinct from (p_day,trim(p_driver),trim(p_vehicle),trim(p_note)) and old_ids=(select array_agg(x order by x) from unnest(p_orders)x) then return;end if;
  raise exception 'Mã chuyến đã sử dụng. Tải lại';
 end if;
 perform 1 from public.orders where id=any(p_orders) order by id for share;
 select count(*) into n from public.orders o where o.id=any(p_orders) and o.status='active' and o.order_date>=p_day::timestamp at time zone 'Asia/Ho_Chi_Minh' and o.order_date<(p_day+1)::timestamp at time zone 'Asia/Ho_Chi_Minh' and not exists(select 1 from public.delivery_trip_orders l where l.order_id=o.id and l.released_at is null);
 if n<>cardinality(p_orders) then raise exception 'Đơn không hợp lệ, đã hủy hoặc đã thuộc chuyến khác';end if;
 insert into public.delivery_trips(id,trip_date,driver,vehicle,note,revision,created_by) values(p_id,p_day,trim(p_driver),trim(p_vehicle),trim(p_note),p_revision,auth.uid());
 insert into public.delivery_trip_orders(trip_id,order_id,code,customer_name) select p_id,o.id,o.code,c.name from public.orders o join public.customers c on c.id=o.customer_id where o.id=any(p_orders);
 insert into public.audit_logs(entity,entity_id,action,changes) values('delivery',p_id,'create',jsonb_build_object('orders',p_orders,'actor',auth.uid()));
end $$;
create function public.v5_trip_status(p_id uuid,p_expected uuid,p_revision uuid,p_status text) returns void
language plpgsql security definer set search_path='' as $$
declare t public.delivery_trips%rowtype;
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421936);
 if p_id is null or p_expected is null or p_revision is null or p_revision=p_expected or p_status is null then raise exception 'Thông tin chuyến không hợp lệ';end if;
 select * into t from public.delivery_trips where id=p_id;
 if not found then raise exception 'Không tìm thấy chuyến';end if;
 if t.revision=p_revision and t.status=p_status then return;end if;
 if t.revision is distinct from p_expected then raise exception 'Chuyến đã thay đổi. Tải lại';end if;
 if not ((t.status='planned' and p_status in ('on_route','cancelled')) or (t.status='on_route' and p_status in ('delivered','cancelled'))) then raise exception 'Không thể chuyển trạng thái chuyến';end if;
 if p_status<>'cancelled' then
  perform 1 from public.orders o join public.delivery_trip_orders l on l.order_id=o.id where l.trip_id=p_id order by o.id for share of o;
  if exists(select 1 from public.delivery_trip_orders l left join public.orders o on o.id=l.order_id where l.trip_id=p_id and o.status is distinct from 'active') then raise exception 'Chuyến có đơn đã hủy hoặc bị xóa. Hủy chuyến và lập lại';end if;
 end if;
 update public.delivery_trips set status=p_status,revision=p_revision,updated_at=now() where id=p_id;
 if p_status='cancelled' then update public.delivery_trip_orders set released_at=now() where trip_id=p_id and released_at is null;end if;
 insert into public.audit_logs(entity,entity_id,action,changes) values('delivery',p_id,'status',jsonb_build_object('before',t.status,'after',p_status,'actor',auth.uid()));
end $$;
revoke all on function public.v5_day(date),public.v5_production_save(uuid,uuid,uuid,date,uuid,numeric,numeric,text),public.v5_trip_create(uuid,uuid,date,text,text,text,uuid[]),public.v5_trip_status(uuid,uuid,uuid,text) from public,anon,service_role;
grant execute on function public.v5_day(date),public.v5_production_save(uuid,uuid,uuid,date,uuid,numeric,numeric,text),public.v5_trip_create(uuid,uuid,date,text,text,text,uuid[]),public.v5_trip_status(uuid,uuid,uuid,text) to authenticated;
notify pgrst,'reload schema';

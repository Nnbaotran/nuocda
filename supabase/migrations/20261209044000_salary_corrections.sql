-- Corrections are append-only wage adjustments. Original cash payouts and attendance remain unchanged.
create table public.salary_corrections (
 id uuid primary key, batch_id uuid not null, employee_id uuid not null,
 month_start date not null check(month_start=date_trunc('month',month_start)::date),
 old_units numeric not null check(old_units>=0), new_units numeric not null check(new_units>=0),
 delta_amount bigint not null, effective_date date not null,
 created_at timestamptz not null default now(), created_by uuid not null,
 foreign key(batch_id,employee_id) references public.salary_payouts(batch_id,employee_id),
 revision bigint generated always as identity unique
);
create index salary_corrections_payout_month on public.salary_corrections(batch_id,employee_id,month_start);
create index salary_corrections_employee_date on public.salary_corrections(employee_id,effective_date);
alter table public.salary_corrections enable row level security;
revoke all on public.salary_corrections from public,anon,authenticated;
grant select on public.salary_corrections to authenticated;
create policy salary_corrections_owner_read on public.salary_corrections for select to authenticated using ((select public.is_owner()));

-- Each correction records exact dates, not an arbitrary aggregate number of days.
create table public.salary_correction_requests (
 id uuid primary key, batch_id uuid not null references public.salary_batches(id),
 changes jsonb not null, created_at timestamptz not null default now(), created_by uuid not null
);
alter table public.salary_correction_requests enable row level security;
revoke all on public.salary_correction_requests from public,anon,authenticated;
create table public.salary_correction_days (
 correction_id uuid not null references public.salary_corrections(id),
 work_date date not null, old_units numeric not null check(old_units in (0,1)),
 new_units numeric not null check(new_units in (0,1)),
 primary key(correction_id,work_date),check(old_units<>new_units)
);
alter table public.salary_correction_days enable row level security;
revoke all on public.salary_correction_days from public,anon,authenticated;
grant select on public.salary_correction_days to authenticated;
create policy salary_correction_days_owner_read on public.salary_correction_days for select to authenticated using ((select public.is_owner()));

-- The original time sheet remains an audit source; the effective view is the one the app reads.
create view public.salary_effective_attendance with (security_invoker=true) as
 with overrides as (
  select distinct on(c.employee_id,d.work_date) c.employee_id,d.work_date,d.new_units
  from public.salary_correction_days d join public.salary_corrections c on c.id=d.correction_id
  join public.salary_batches b on b.id=c.batch_id and b.voided_at is null
  order by c.employee_id,d.work_date,c.revision desc
 )
 select coalesce(a.employee_id,o.employee_id) employee_id,coalesce(a.work_date,o.work_date) work_date,
  case when o.new_units is null or o.new_units=a.units then a.status
       when o.new_units=1 then 'present' else 'absent' end status,
  coalesce(o.new_units,a.units) units,a.check_in,a.check_out,coalesce(a.note,'') note
 from public.attendance a full join overrides o on o.employee_id=a.employee_id and o.work_date=a.work_date;
revoke all on public.salary_effective_attendance from public,anon,authenticated;
grant select on public.salary_effective_attendance to authenticated;

create function public.salary_attendance_effective(p_from date,p_to date)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ mới được thao tác' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'Khoảng ngày không hợp lệ';end if;
 return coalesce((select jsonb_agg(to_jsonb(a) order by a.employee_id,a.work_date)
   from public.salary_effective_attendance a where a.work_date between p_from and p_to),'[]'::jsonb);
end $$;
revoke all on function public.salary_attendance_effective(date,date) from public,anon;
grant execute on function public.salary_attendance_effective(date,date) to authenticated;

create function public.salary_correction_cells(p_batch_id uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ mới được thao tác' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('employee_id',p.employee_id,'work_date',g.d::date,
  'original_units',coalesce(a.units,0),'units',coalesce(v.units,0),'status',v.status) order by p.employee_id,g.d)
 from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id and b.voided_at is null
 cross join lateral generate_series(p.period_start::timestamp,p.period_end::timestamp,interval '1 day') g(d)
 left join public.attendance a on a.employee_id=p.employee_id and a.work_date=g.d::date
 left join public.salary_effective_attendance v on v.employee_id=p.employee_id and v.work_date=g.d::date
 where p.batch_id=p_batch_id),'[]'::jsonb);
end $$;
revoke all on function public.salary_correction_cells(uuid) from public,anon;
grant execute on function public.salary_correction_cells(uuid) to authenticated;

create function public.correct_salary_days(p_batch_id uuid,p_changes jsonb,p_request_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare n integer; item record; grp record; p record; rate bigint; denom integer;
 d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; latest_end date;
 current_units numeric; old_total numeric; new_total numeric; original_total numeric; original_base numeric;
 difference bigint; correction_id uuid; canonical jsonb;
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421931);
 if p_request_id is null or p_batch_id is null or jsonb_typeof(p_changes) is distinct from 'array' then raise exception 'Yêu cầu không hợp lệ';end if;
 n:=jsonb_array_length(p_changes);
 if n<1 or n>5000 then raise exception 'Chọn ngày công cần sửa (tối đa 5000 ô mỗi lần)';end if;
 select jsonb_agg(to_jsonb(x) order by x.employee_id,x.work_date) into canonical
 from jsonb_to_recordset(p_changes) x(employee_id uuid,work_date date,old_units numeric,new_units numeric);
 if exists(select 1 from public.salary_correction_requests r where r.id=p_request_id) then
  if exists(select 1 from public.salary_correction_requests r where r.id=p_request_id and r.batch_id=p_batch_id and r.changes=canonical) then return p_request_id;end if;
  raise exception 'Mã giao dịch đã được sử dụng';
 end if;
 if not exists(select 1 from public.salary_batches b where b.id=p_batch_id and b.voided_at is null) then raise exception 'Phiếu không tồn tại hoặc đã hủy';end if;
 if exists(select 1 from jsonb_to_recordset(canonical) x(employee_id uuid,work_date date,old_units numeric,new_units numeric)
 where x.employee_id is null or x.work_date is null or x.old_units is null or x.new_units is null
 or x.old_units not in(0,1) or x.new_units not in(0,1) or x.old_units=x.new_units)
 or n<>(select count(distinct (x.employee_id,x.work_date)) from jsonb_to_recordset(canonical) x(employee_id uuid,work_date date)) then
  raise exception 'Ngày công không hợp lệ hoặc trùng lặp';end if;
 -- Validate every date before writing any ledger record.
 for item in select * from jsonb_to_recordset(canonical) x(employee_id uuid,work_date date,old_units numeric,new_units numeric) loop
  if not exists(select 1 from public.salary_payouts s where s.batch_id=p_batch_id and s.employee_id=item.employee_id and item.work_date between s.period_start and s.period_end) then
   raise exception 'Ngày không thuộc kỳ đã chốt của nhân viên';end if;
  select coalesce((select a.units from public.salary_effective_attendance a where a.employee_id=item.employee_id and a.work_date=item.work_date),0) into current_units;
  if current_units is distinct from item.old_units then raise exception 'Ngày công đã thay đổi. Mở lại phiếu trước khi sửa.';end if;
 end loop;
 insert into public.salary_correction_requests(id,batch_id,changes,created_by) values(p_request_id,p_batch_id,canonical,auth.uid());
 for grp in select x.employee_id,date_trunc('month',x.work_date)::date month_start,sum(x.new_units-x.old_units) change_units
  from jsonb_to_recordset(canonical) x(employee_id uuid,work_date date,old_units numeric,new_units numeric)
  group by x.employee_id,date_trunc('month',x.work_date)::date order by x.employee_id,date_trunc('month',x.work_date)::date
 loop
  select s.* into strict p from public.salary_payouts s where s.batch_id=p_batch_id and s.employee_id=grp.employee_id;
  rate:=(p.snapshot->>'salary_amount')::bigint;
  denom:=case when p.snapshot->>'salary_type'='monthly' then (grp.month_start+interval '1 month')::date-grp.month_start else 1 end;
  select coalesce(sum(q.units),0),coalesce(sum(round(rate::numeric*q.units/(case when p.snapshot->>'salary_type'='monthly' then q.ndays else 1 end))),0)
  into original_total,original_base from (
   select sum(a.units) units,((date_trunc('month',a.work_date)+interval '1 month')::date-date_trunc('month',a.work_date)::date) ndays
   from public.attendance a where a.employee_id=p.employee_id and a.work_date between p.period_start and p.period_end
   group by date_trunc('month',a.work_date)
  ) q;
  if original_total is distinct from (p.snapshot->>'work_units')::numeric or original_base is distinct from (p.snapshot->>'base_pay')::numeric then
   raise exception 'Dữ liệu công gốc không khớp phiếu. Cần đối soát trước khi chỉnh sửa.';end if;
  select coalesce(sum(a.units),0) into old_total from public.salary_effective_attendance a
   where a.employee_id=p.employee_id and a.work_date between greatest(p.period_start,grp.month_start) and least(p.period_end,(grp.month_start+interval '1 month')::date-1);
  new_total:=old_total+grp.change_units;
  difference:=(round(rate::numeric*new_total/denom)-round(rate::numeric*old_total/denom))::bigint;
  select max(s.period_end) into latest_end from public.salary_payouts s join public.salary_batches b on b.id=s.batch_id where s.employee_id=p.employee_id and b.voided_at is null;
  correction_id:=gen_random_uuid();
  insert into public.salary_corrections(id,batch_id,employee_id,month_start,old_units,new_units,delta_amount,effective_date,created_by)
  values(correction_id,p_batch_id,p.employee_id,grp.month_start,old_total,new_total,difference,greatest(d,latest_end+1),auth.uid());
  insert into public.salary_correction_days(correction_id,work_date,old_units,new_units)
  select correction_id,x.work_date,x.old_units,x.new_units from jsonb_to_recordset(canonical) x(employee_id uuid,work_date date,old_units numeric,new_units numeric)
  where x.employee_id=p.employee_id and date_trunc('month',x.work_date)::date=grp.month_start;
 end loop;
 insert into public.audit_logs(entity,entity_id,action,changes) values('salary_correction',p_request_id,'create',jsonb_build_object('batch_id',p_batch_id,'days',canonical));
 return p_request_id;
end $$;
revoke all on function public.correct_salary_days(uuid,jsonb,uuid) from public,anon;
grant execute on function public.correct_salary_days(uuid,jsonb,uuid) to authenticated;

create or replace function public.payroll_period_preview(p_month date)
returns table(employee_id uuid,employee_name text,"position" text,salary_type text,salary_amount bigint,
 days_in_month integer,work_units numeric,base_pay bigint,bonus bigint,penalty bigint,
 advance_amount bigint,carry_in bigint,net_pay bigint,period_start date,period_end date,can_close boolean)
language plpgsql stable security invoker set search_path='' as $$
declare m0 date:=date_trunc('month',p_month)::date;
 m1 date:=(m0+interval '1 month')::date;
 cutoff date:=least(m1-1,(now() at time zone 'Asia/Ho_Chi_Minh')::date);
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ mới được thao tác' using errcode='42501'; end if;
 if p_month is null or m0>cutoff then raise exception 'Tháng không hợp lệ';end if;
 return query
 with periods as (
  select e.*,coalesce(prev.period_end+1,first_activity.first_day) as starts,coalesce(prev.carry_out,0)::bigint as carried,
    prev.period_end as last_end
  from public.employees e
  left join lateral(select p.period_end,p.carry_out from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id
    where p.employee_id=e.id and b.voided_at is null order by p.period_end desc limit 1) prev on true
  left join lateral(select least(
    (select min(t.work_date) from public.attendance t where t.employee_id=e.id and t.units>0),
    (select min(t.adj_date) from public.salary_adjustments t where t.employee_id=e.id),
    (select min(t.effective_date) from public.salary_advances t where t.employee_id=e.id)
  ) as first_day) first_activity on prev.period_end is null
 ), amounts as (
  select e.*,
   coalesce(w.units,0)::numeric as units,coalesce(w.base,0)::bigint as base,
   (coalesce(a.bonus,0)+coalesce(c.credit,0))::bigint as bonuses,(coalesce(a.penalty,0)+coalesce(c.debit,0))::bigint as penalties,
   coalesce(v.amount,0)::bigint as advances
  from periods e
  left join lateral(
   select sum(q.units) units,sum(case when e.salary_type='monthly' then round(e.salary_amount::numeric*q.units/q.ndays)
            else round(e.salary_amount::numeric*q.units) end) base
   from (select sum(t.units) units, ((date_trunc('month',t.work_date)+interval '1 month')::date-date_trunc('month',t.work_date)::date) ndays
      from public.attendance t where t.employee_id=e.id and t.work_date between e.starts and cutoff
      group by date_trunc('month',t.work_date)) q
  ) w on true
  left join lateral(select sum(t.amount) filter(where t.kind='bonus') bonus,sum(t.amount) filter(where t.kind='penalty') penalty
   from public.salary_adjustments t where t.employee_id=e.id and t.adj_date between e.starts and cutoff) a on true
  left join lateral(select sum(t.amount) amount from public.salary_advances t
   where t.employee_id=e.id and t.effective_date between e.starts and cutoff) v on true
  left join lateral(select sum(greatest(t.delta_amount,0)) credit,sum(greatest(-t.delta_amount,0)) debit
   from public.salary_corrections t where t.employee_id=e.id and t.effective_date between e.starts and cutoff) c on true
 )
 select x.id,x.name,x.position,x.salary_type,x.salary_amount,m1-m0,x.units,x.base,x.bonuses,x.penalties,x.advances,
   case when x.starts<=cutoff or x.last_end=cutoff then x.carried else 0 end,
   case when x.starts<=cutoff then x.base+x.bonuses-x.penalties-x.advances+x.carried when x.last_end=cutoff then x.carried else 0 end,
   x.starts,cutoff,coalesce(x.starts<=cutoff,false)
 from amounts x where x.is_active or x.units<>0 or x.bonuses<>0 or x.penalties<>0 or x.advances<>0 or x.carried<>0
 order by x.name,x.id;
end $$;

create or replace function public.void_salary_batch(p_batch_id uuid,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421931);
 if nullif(trim(p_reason),'') is null then raise exception 'Cần lý do hủy';end if;
 if not exists(select 1 from public.salary_batches where id=p_batch_id and voided_at is null) then raise exception 'Phiếu không tồn tại hoặc đã hủy';end if;
 if exists(select 1 from public.salary_corrections c where c.batch_id=p_batch_id) then
  raise exception 'Phiếu đã điều chỉnh số công. Giữ phiếu gốc và điều chỉnh lại số công nếu cần.';
 end if;
 if exists(select 1 from public.salary_payouts a join public.salary_payouts p on p.employee_id=a.employee_id and p.period_end>a.period_end
 join public.salary_batches b on b.id=p.batch_id and b.voided_at is null where a.batch_id=p_batch_id) then
  raise exception 'Phải hủy kỳ mới hơn của các nhân viên liên quan trước';
 end if;
 update public.salary_batches set voided_at=now(),voided_by=auth.uid(),void_reason=trim(p_reason) where id=p_batch_id;
 insert into public.audit_logs(entity,entity_id,action,changes) values('salary_batch',p_batch_id,'void',jsonb_build_object('reason',trim(p_reason)));
end $$;


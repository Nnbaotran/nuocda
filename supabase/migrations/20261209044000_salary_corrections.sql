-- Corrections are append-only wage adjustments. Original cash payouts and attendance remain unchanged.
create table public.salary_corrections (
 id uuid primary key, batch_id uuid not null, employee_id uuid not null,
 month_start date not null check(month_start=date_trunc('month',month_start)::date),
 old_units numeric not null check(old_units>=0), new_units numeric not null check(new_units>=0),
 delta_amount bigint not null, effective_date date not null,
 created_at timestamptz not null default now(), created_by uuid not null,
 foreign key(batch_id,employee_id) references public.salary_payouts(batch_id,employee_id),
 check(old_units<>new_units)
);
create index salary_corrections_payout_month on public.salary_corrections(batch_id,employee_id,month_start);
create index salary_corrections_employee_date on public.salary_corrections(employee_id,effective_date);
alter table public.salary_corrections enable row level security;
revoke all on public.salary_corrections from public,anon,authenticated;
grant select on public.salary_corrections to authenticated;
create policy salary_corrections_owner_read on public.salary_corrections for select to authenticated using ((select public.is_owner()));

create function public.salary_correction_months(p_batch_id uuid,p_employee_id uuid)
returns table(month_start date,original_units numeric,work_units numeric,max_units integer)
language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ mới được thao tác' using errcode='42501';end if;
 return query
 select q.m, a.units,a.units+c.units,
  3*(least(p.period_end,(q.m+interval '1 month')::date-1)-greatest(p.period_start,q.m)+1)
 from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id
 cross join lateral(select g::date m from generate_series(date_trunc('month',p.period_start)::timestamp,date_trunc('month',p.period_end)::timestamp,interval '1 month') g) q
 cross join lateral(select coalesce(sum(t.units),0)::numeric units from public.attendance t
  where t.employee_id=p.employee_id and t.work_date between greatest(p.period_start,q.m) and least(p.period_end,(q.m+interval '1 month')::date-1)) a
 cross join lateral(select coalesce(sum(t.new_units-t.old_units),0)::numeric units from public.salary_corrections t
  where t.batch_id=p.batch_id and t.employee_id=p.employee_id and t.month_start=q.m) c
 where p.batch_id=p_batch_id and p.employee_id=p_employee_id and b.voided_at is null order by q.m;
end $$;
revoke all on function public.salary_correction_months(uuid,uuid) from public,anon;
grant execute on function public.salary_correction_months(uuid,uuid) to authenticated;

create function public.correct_salary_units(p_batch_id uuid,p_employee_id uuid,p_month date,p_expected numeric,p_units numeric,p_request_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare r record; p record; d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; latest_end date;
 rate bigint; denom integer; difference bigint; original_total numeric; original_base numeric;
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421931);
 if p_request_id is null or p_month is null or p_expected is null or p_units is null or p_units<0 or p_units<>round(p_units,2) then raise exception 'Số công không hợp lệ';end if;
 if exists(select 1 from public.salary_corrections c where c.id=p_request_id) then
  if exists(select 1 from public.salary_corrections c where c.id=p_request_id and c.batch_id=p_batch_id and c.employee_id=p_employee_id and c.month_start=p_month and c.old_units=p_expected and c.new_units=p_units) then return p_request_id;end if;
  raise exception 'Mã giao dịch đã được sử dụng';
 end if;
 select s.* into p from public.salary_payouts s join public.salary_batches b on b.id=s.batch_id
 where s.batch_id=p_batch_id and s.employee_id=p_employee_id and b.voided_at is null;
 if not found then raise exception 'Phiếu không tồn tại hoặc đã hủy';end if;
 select * into r from public.salary_correction_months(p_batch_id,p_employee_id) q where q.month_start=p_month;
 if not found or p_units>r.max_units then raise exception 'Số công vượt giới hạn kỳ lương';end if;
 if r.work_units is distinct from p_expected then raise exception 'Số công đã thay đổi. Mở lại phiếu trước khi sửa.';end if;
 if p_units=p_expected then raise exception 'Số công chưa thay đổi';end if;
 rate:=(p.snapshot->>'salary_amount')::bigint;
 denom:=case when p.snapshot->>'salary_type'='monthly' then (p_month+interval '1 month')::date-p_month else 1 end;
 select sum(q.original_units),sum(round(rate::numeric*q.original_units/(case when p.snapshot->>'salary_type'='monthly' then (q.month_start+interval '1 month')::date-q.month_start else 1 end)))
 into original_total,original_base from public.salary_correction_months(p_batch_id,p_employee_id) q;
 if original_total is distinct from (p.snapshot->>'work_units')::numeric or original_base is distinct from (p.snapshot->>'base_pay')::numeric then
  raise exception 'Dữ liệu công gốc không khớp phiếu. Cần đối soát trước khi chỉnh sửa.';
 end if;
 difference:=(round(rate::numeric*p_units/denom)-round(rate::numeric*p_expected/denom))::bigint;
 select max(s.period_end) into latest_end from public.salary_payouts s join public.salary_batches b on b.id=s.batch_id where s.employee_id=p_employee_id and b.voided_at is null;
 insert into public.salary_corrections(id,batch_id,employee_id,month_start,old_units,new_units,delta_amount,effective_date,created_by)
 values(p_request_id,p_batch_id,p_employee_id,p_month,p_expected,p_units,difference,greatest(d,latest_end+1),auth.uid());
 insert into public.audit_logs(entity,entity_id,action,changes) values('salary_correction',p_request_id,'create',jsonb_build_object('batch_id',p_batch_id,'employee_id',p_employee_id,'month',p_month,'old_units',p_expected,'new_units',p_units,'delta_amount',difference));
 return p_request_id;
end $$;
revoke all on function public.correct_salary_units(uuid,uuid,date,numeric,numeric,uuid) from public,anon;
grant execute on function public.correct_salary_units(uuid,uuid,date,numeric,numeric,uuid) to authenticated;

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


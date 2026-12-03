-- Per-employee settlements. Existing attendance and adjustment records are retained.
-- This cutover is only safe for an installation without legacy closed payroll.
do $$ begin
 if exists(select 1 from public.payroll) then raise exception 'Legacy closed payroll exists; reconcile before cutover'; end if;
end $$;

create table public.salary_batches (
 id uuid primary key, period_month date not null, period_end date not null,
 paid_on date not null, created_at timestamptz not null default now(), created_by uuid not null,
 voided_at timestamptz, voided_by uuid, void_reason text,
 check(period_month=date_trunc('month',period_month)::date),
 check(period_end>=period_month and period_end<(period_month+interval '1 month')::date)
);
create table public.salary_payouts (
 batch_id uuid not null references public.salary_batches(id), employee_id uuid not null references public.employees(id),
 period_start date not null, period_end date not null, net_pay bigint not null,
 paid_amount bigint not null check(paid_amount>=0), carry_out bigint not null check(carry_out<=0),
 snapshot jsonb not null, primary key(batch_id,employee_id),
 check(period_start<=period_end), check(paid_amount=greatest(net_pay,0)),check(carry_out=least(net_pay,0))
);
create index salary_payout_employee_date on public.salary_payouts(employee_id,period_end desc);
create table public.salary_advances (
 id uuid primary key, employee_id uuid not null references public.employees(id),
 paid_on date not null, effective_date date not null, amount bigint not null check(amount>0 and amount<=10000000000),
 created_at timestamptz not null default now(),created_by uuid not null,
 check(effective_date>=paid_on)
);
create index salary_advance_employee_date on public.salary_advances(employee_id,effective_date);
alter table public.salary_batches enable row level security;
alter table public.salary_payouts enable row level security;
alter table public.salary_advances enable row level security;
revoke all on public.salary_batches,public.salary_payouts,public.salary_advances from public,anon,authenticated;
grant select on public.salary_batches,public.salary_payouts,public.salary_advances to authenticated;
create policy salary_batches_owner_read on public.salary_batches for select to authenticated using ((select public.is_owner()));
create policy salary_payouts_owner_read on public.salary_payouts for select to authenticated using ((select public.is_owner()));
create policy salary_advances_owner_read on public.salary_advances for select to authenticated using ((select public.is_owner()));

-- One serialization gate for all payroll writers, acquired before row locks.
create function public._salary_writer_gate() returns trigger language plpgsql security invoker set search_path='' as $$
begin perform pg_advisory_xact_lock(78421931); return null; end $$;
create trigger salary_attendance_gate before insert or update or delete on public.attendance for each statement execute function public._salary_writer_gate();
create trigger salary_adjustments_gate before insert or update or delete on public.salary_adjustments for each statement execute function public._salary_writer_gate();
create trigger salary_employees_gate before insert or update or delete on public.employees for each statement execute function public._salary_writer_gate();
create function public._salary_period_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare d0 date; d1 date; e0 uuid; e1 uuid;
begin
 if tg_op in ('UPDATE','DELETE') then
   e0:=old.employee_id;
   if tg_table_name='attendance' then d0:=old.work_date; else d0:=old.adj_date; end if;
 end if;
 if tg_op in ('INSERT','UPDATE') then
   e1:=new.employee_id;
   if tg_table_name='attendance' then d1:=new.work_date; else d1:=new.adj_date; end if;
 end if;
 if exists(select 1 from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id
  where b.voided_at is null and ((p.employee_id=e0 and d0 between p.period_start and p.period_end)
  or (p.employee_id=e1 and d1 between p.period_start and p.period_end))) then
  raise exception 'Ngày công/thưởng phạt thuộc kỳ đã trả lương. Hủy phiếu chốt phù hợp trước khi sửa.';
 end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger salary_attendance_period_guard before insert or update or delete on public.attendance for each row execute function public._salary_period_guard();
create trigger salary_adjustments_period_guard before insert or update or delete on public.salary_adjustments for each row execute function public._salary_period_guard();
revoke all on function public._salary_writer_gate(),public._salary_period_guard() from public,anon,authenticated;

-- Initial settlement begins at the selected month's first day. Subsequent
-- settlements start immediately after the last non-void period (also across months).
create function public.payroll_period_preview(p_month date)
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
  select e.*,coalesce(prev.period_end+1,m0) as starts,coalesce(prev.carry_out,0)::bigint as carried,
    prev.period_end as last_end
  from public.employees e
  left join lateral(select p.period_end,p.carry_out from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id
    where p.employee_id=e.id and b.voided_at is null order by p.period_end desc limit 1) prev on true
 ), amounts as (
  select e.*,
   coalesce(w.units,0)::numeric as units,coalesce(w.base,0)::bigint as base,
   coalesce(a.bonus,0)::bigint as bonuses,coalesce(a.penalty,0)::bigint as penalties,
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
   where t.employee_id=e.id and t.effective_date between coalesce(e.last_end+1,'-infinity'::date) and cutoff) v on true
 )
 select x.id,x.name,x.position,x.salary_type,x.salary_amount,m1-m0,x.units,x.base,x.bonuses,x.penalties,x.advances,
   case when x.starts<=cutoff or x.last_end=cutoff then x.carried else 0 end,
   case when x.starts<=cutoff then x.base+x.bonuses-x.penalties-x.advances+x.carried when x.last_end=cutoff then x.carried else 0 end,
   x.starts,cutoff,x.starts<=cutoff
 from amounts x where x.is_active or x.units<>0 or x.bonuses<>0 or x.penalties<>0 or x.advances<>0 or x.carried<>0
 order by x.name,x.id;
end $$;
-- The settlement compares the entire preview under the writer gate, not client-supplied amounts.
create function public.settle_salary_period(p_month date,p_rows jsonb,p_request_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare expected jsonb; actual jsonb; n integer; cutoff date; m0 date:=date_trunc('month',p_month)::date;
begin
 perform public._require_owner();
 perform pg_advisory_xact_lock(78421931);
 if p_request_id is null or jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Yêu cầu không hợp lệ';end if;
 n:=jsonb_array_length(p_rows);
 if n<1 or n>1000 then raise exception 'Chọn nhân viên';end if;
 select jsonb_agg(t.value order by t.value->>'employee_id') into expected from jsonb_array_elements(p_rows) t;
 if exists(select 1 from public.salary_batches where id=p_request_id) then
   select jsonb_agg(p.snapshot order by p.employee_id::text) into actual from public.salary_payouts p where p.batch_id=p_request_id;
   if actual=expected and exists(select 1 from public.salary_batches b where b.id=p_request_id and b.voided_at is null and b.period_month=m0) then return p_request_id;end if;
   raise exception 'Mã giao dịch đã được sử dụng';
 end if;
 select jsonb_agg(to_jsonb(v) order by v.employee_id::text),max(v.period_end)
 into actual,cutoff from public.payroll_period_preview(p_month) v
 where v.can_close and v.employee_id in(select (j.value->>'employee_id')::uuid from jsonb_array_elements(p_rows) j);
 if actual is distinct from expected or jsonb_array_length(actual) is distinct from n then raise exception 'Bảng lương đã thay đổi. Tải lại và kiểm tra trước khi chốt.';end if;
 insert into public.salary_batches(id,period_month,period_end,paid_on,created_by)
 values(p_request_id,m0,cutoff,(now() at time zone 'Asia/Ho_Chi_Minh')::date,auth.uid());
 insert into public.salary_payouts(batch_id,employee_id,period_start,period_end,net_pay,paid_amount,carry_out,snapshot)
 select p_request_id,(j->>'employee_id')::uuid,(j->>'period_start')::date,(j->>'period_end')::date,
 (j->>'net_pay')::bigint,greatest((j->>'net_pay')::bigint,0),least((j->>'net_pay')::bigint,0),j
 from jsonb_array_elements(actual) j;
 insert into public.audit_logs(entity,entity_id,action,changes) values('salary_batch',p_request_id,'close',jsonb_build_object('rows',actual));
 return p_request_id;
end $$;
create function public.record_salary_advance(p_employee_id uuid,p_amount bigint,p_request_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; last_end date;
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421931);
 if p_request_id is null or p_amount is null or p_amount<=0 or p_amount>10000000000 then raise exception 'Số tiền không hợp lệ';end if;
 if exists(select 1 from public.salary_advances a where a.id=p_request_id) then
  if exists(select 1 from public.salary_advances a where a.id=p_request_id and a.employee_id=p_employee_id and a.amount=p_amount) then return p_request_id;end if;
  raise exception 'Mã giao dịch đã được sử dụng';
 end if;
 if not exists(select 1 from public.employees where id=p_employee_id and is_active) then raise exception 'Nhân viên không hoạt động';end if;
 select max(p.period_end) into last_end from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id where p.employee_id=p_employee_id and b.voided_at is null;
 insert into public.salary_advances(id,employee_id,paid_on,effective_date,amount,created_by)
 values(p_request_id,p_employee_id,d,greatest(d,coalesce(last_end+1,d)),p_amount,auth.uid());
 insert into public.audit_logs(entity,entity_id,action,changes) values('salary_advance',p_request_id,'create',jsonb_build_object('employee_id',p_employee_id,'amount',p_amount));
 return p_request_id;
end $$;
create function public.void_salary_batch(p_batch_id uuid,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421931);
 if nullif(trim(p_reason),'') is null then raise exception 'Cần lý do hủy';end if;
 if not exists(select 1 from public.salary_batches where id=p_batch_id and voided_at is null) then raise exception 'Phiếu không tồn tại hoặc đã hủy';end if;
 if exists(select 1 from public.salary_payouts a join public.salary_payouts p on p.employee_id=a.employee_id and p.period_end>a.period_end
 join public.salary_batches b on b.id=p.batch_id and b.voided_at is null where a.batch_id=p_batch_id) then
  raise exception 'Phải hủy kỳ mới hơn của các nhân viên liên quan trước';
 end if;
 update public.salary_batches set voided_at=now(),voided_by=auth.uid(),void_reason=trim(p_reason) where id=p_batch_id;
 insert into public.audit_logs(entity,entity_id,action,changes) values('salary_batch',p_batch_id,'void',jsonb_build_object('reason',trim(p_reason)));
end $$;
revoke all on function public.payroll_period_preview(date),public.settle_salary_period(date,jsonb,uuid),public.record_salary_advance(uuid,bigint,uuid),public.void_salary_batch(uuid,text) from public,anon;
grant execute on function public.payroll_period_preview(date),public.settle_salary_period(date,jsonb,uuid),public.record_salary_advance(uuid,bigint,uuid),public.void_salary_batch(uuid,text) to authenticated;
-- Old PWA tabs cannot write a second, incompatible payroll ledger.
revoke execute on function public.close_payroll(date),public.reopen_payroll(date,text) from public,anon,authenticated;

-- Reporting records actual wage cash outflow on payment date, including advances, never negative cash.
create view public.salary_cash_events with (security_invoker=true) as
 select b.paid_on as cash_date,p.paid_amount as amount from public.salary_batches b join public.salary_payouts p on p.batch_id=b.id where b.voided_at is null
 union all select a.paid_on,a.amount from public.salary_advances a;
revoke all on public.salary_cash_events from public,anon,authenticated;
grant select on public.salary_cash_events to authenticated;
alter function public.report_overview(date,date,boolean) rename to report_overview_legacy_v1;
revoke execute on function public.report_overview_legacy_v1(date,date,boolean) from public,anon,authenticated;
create function public.report_overview(p_from date default null,p_to date default null,p_include_payroll boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d jsonb; f date; t date; cash bigint; old_sum jsonb; series jsonb; open_months jsonb;
begin
 perform public._require_owner();
 d:=public.report_overview_legacy_v1(p_from,p_to,p_include_payroll);
 if not p_include_payroll then return d;end if;
 f:=(d->'range'->>'from')::date;t:=(d->'range'->>'to')::date;
 -- The default all-time range must include wage-only dates as well.
 if p_from is null then
  f:=least(f,coalesce((select min(c.cash_date) from public.salary_cash_events c where c.cash_date<=t),f));
  d:=public.report_overview_legacy_v1(f,p_to,true);
 end if;
 select coalesce(sum(c.amount),0)::bigint into cash from public.salary_cash_events c where c.cash_date between f and t;
 old_sum:=d->'summary';
 select coalesce(jsonb_agg(to_char(m,'YYYY-MM') order by m),'[]'::jsonb) into open_months
 from (select distinct date_trunc('month',a.work_date)::date m from public.attendance a
 where a.work_date between f and t and a.units<>0 and not exists(
  select 1 from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id
  where b.voided_at is null and p.employee_id=a.employee_id and a.work_date between p.period_start and p.period_end)
 union select distinct date_trunc('month',a.adj_date)::date m from public.salary_adjustments a
 where a.adj_date between f and t and not exists(
  select 1 from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id
  where b.voided_at is null and p.employee_id=a.employee_id and a.adj_date between p.period_start and p.period_end)) months;
 d:=jsonb_set(d,'{summary}',old_sum||jsonb_build_object('payroll',(old_sum->>'payroll')::numeric+cash,'profit',(old_sum->>'profit')::numeric-cash,'payroll_open_months',open_months));
 select coalesce(jsonb_agg(j||jsonb_build_object('payroll',(j->>'payroll')::numeric+c.amount,'profit',(j->>'profit')::numeric-c.amount) order by ord),'[]'::jsonb) into series
 from jsonb_array_elements(d->'series') with ordinality x(j,ord)
 cross join lateral(select coalesce(sum(v.amount),0)::bigint amount from public.salary_cash_events v
 where v.cash_date between greatest(f,case when d->>'granularity'='day' then (j->>'key')::date else ((j->>'key')||'-01')::date end)
 and least(t,case when d->>'granularity'='day' then (j->>'key')::date else (((j->>'key')||'-01')::date+interval '1 month - 1 day')::date end)) c;
 return jsonb_set(d,'{series}',series);
end $$;
revoke all on function public.report_overview(date,date,boolean) from public,anon;
grant execute on function public.report_overview(date,date,boolean) to authenticated;

-- Transaction-local integration smoke test. The intentional subtransaction rollback
-- removes every fixture and audit row. A real assertion failure aborts the migration.
do $$
declare owner_id uuid; emp uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid();
 prev_month date:=(date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')-interval '1 month')::date;
 m date:=date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')::date;
 d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
 p1 uuid:=gen_random_uuid(); p2 uuid:=gen_random_uuid(); adv uuid:=gen_random_uuid(); a2 uuid:=gen_random_uuid();
 expected jsonb; actual jsonb; n bigint; denied boolean; info jsonb;
begin
 select id into owner_id from public.profiles where role='OWNER' and is_active limit 1;
 if owner_id is null then raise exception 'No active owner to verify payroll';end if;
 begin
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  insert into public.employees(id,name,salary_type,salary_amount,is_active) values(emp,'__payroll_transaction_test__','daily',100000,true),(other_id,'__payroll_transaction_test_2__','daily',200000,true);
  insert into public.attendance(employee_id,work_date,status,units) values(emp,m-1,'present',1),(emp,d,'present',1),(other_id,d,'present',1);
  select jsonb_agg(to_jsonb(v)) into expected from public.payroll_period_preview(prev_month) v where v.employee_id=emp;
  if (expected->0->>'net_pay')::bigint<>100000 then raise exception 'TEST positive amount';end if;
  perform public.settle_salary_period(prev_month,expected,p1);
  if public.settle_salary_period(prev_month,expected,p1)<>p1 then raise exception 'TEST idempotency';end if;
  perform public.record_salary_advance(emp,150000,adv);
  perform public.record_salary_advance(emp,150000,adv);
  select count(*) into n from public.salary_advances where id=adv;
  if n<>1 then raise exception 'TEST duplicate advance';end if;
  select jsonb_agg(to_jsonb(v)) into expected from public.payroll_period_preview(m) v where v.employee_id=emp;
  if (expected->0->>'net_pay')::bigint<>-50000 or (expected->0->>'period_start')::date<>m then raise exception 'TEST negative balance or start';end if;
  denied:=false;
  begin perform public.settle_salary_period(m,jsonb_set(expected,'{0,net_pay}','1'::jsonb),gen_random_uuid()); exception when raise_exception then denied:=true;end;
  if not denied then raise exception 'TEST stale preview accepted';end if;
  perform public.settle_salary_period(m,expected,p2);
  if not exists(select 1 from public.salary_payouts where batch_id=p2 and paid_amount=0 and carry_out=-50000) then raise exception 'TEST negative carry';end if;
  if not exists(select 1 from public.payroll_period_preview(m) v where v.employee_id=emp and not v.can_close and v.net_pay=-50000) then raise exception 'TEST repeat close';end if;
  if not exists(select 1 from public.payroll_period_preview(m) v where v.employee_id=other_id and v.can_close and v.net_pay=200000) then raise exception 'TEST isolation';end if;
  denied:=false;
  begin update public.attendance set units=.5 where employee_id=emp and work_date=d; exception when raise_exception then denied:=true;end;
  if not denied then raise exception 'TEST paid attendance can be changed';end if;
  update public.attendance set units=.5 where employee_id=other_id and work_date=d;
  perform public.record_salary_advance(emp,20000,a2);
  if not exists(select 1 from public.salary_advances where id=a2 and effective_date=d+1) then raise exception 'TEST next period advance';end if;
  denied:=false;
  begin perform public.void_salary_batch(p1,'test');exception when raise_exception then denied:=true;end;
  if not denied then raise exception 'TEST allowed void older period';end if;
  perform public.void_salary_batch(p2,'test');
  if not exists(select 1 from public.payroll_period_preview(m) v where v.employee_id=emp and v.can_close and v.net_pay=-50000) then raise exception 'TEST void restores balance';end if;
  select coalesce(sum(amount),0) into n from public.salary_cash_events where cash_date=d;
  if n<>270000 then raise exception 'TEST cash ledger expected 270000 got %',n;end if;
  info:=public.report_overview(d,d,true);
  if (info->'summary'->>'payroll')::bigint<>270000 or (info->'series'->0->>'payroll')::bigint<>270000 then raise exception 'TEST report integration';end if;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  denied:=false;begin perform public.payroll_period_preview(m);exception when insufficient_privilege then denied:=true;end;
  if not denied then raise exception 'TEST non-owner access';end if;
  raise sqlstate 'P0009' using message='ROLLBACK_SUCCESSFUL_PAYROLL_FIXTURES';
 exception when sqlstate 'P0009' then
  if sqlerrm<>'ROLLBACK_SUCCESSFUL_PAYROLL_FIXTURES' then raise;end if;
 end;
 if exists(select 1 from public.employees where id in(emp,other_id)) or exists(select 1 from public.salary_batches) or exists(select 1 from public.salary_advances) then raise exception 'TEST fixture rollback';end if;
end $$;

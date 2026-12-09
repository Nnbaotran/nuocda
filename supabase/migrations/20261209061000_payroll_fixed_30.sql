-- Fixed 30-day divisor and nearest-1000 cash settlement; preserve old payouts.
alter table public.salary_corrections add column exact_delta_amount bigint;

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
   select sum(t.units) units,round(e.salary_amount::numeric*sum(t.units)/(case when e.salary_type='monthly' then 30 else 1 end)) base
   from public.attendance t where t.employee_id=e.id and t.work_date between e.starts and cutoff
  ) w on true
  left join lateral(select sum(t.amount) filter(where t.kind='bonus') bonus,sum(t.amount) filter(where t.kind='penalty') penalty
   from public.salary_adjustments t where t.employee_id=e.id and t.adj_date between e.starts and cutoff) a on true
  left join lateral(select sum(t.amount) amount from public.salary_advances t
   where t.employee_id=e.id and t.effective_date between e.starts and cutoff) v on true
  left join lateral(select sum(greatest(t.delta_amount,0)) credit,sum(greatest(-t.delta_amount,0)) debit
   from public.salary_corrections t where t.employee_id=e.id and t.effective_date between e.starts and cutoff) c on true
 )
 select x.id,x.name,x.position,x.salary_type,x.salary_amount,30,x.units,x.base,x.bonuses,x.penalties,x.advances,
   case when x.starts<=cutoff or x.last_end=cutoff then x.carried else 0 end,
   case when x.starts<=cutoff then x.base+x.bonuses-x.penalties-x.advances+x.carried when x.last_end=cutoff then x.carried else 0 end,
   x.starts,cutoff,coalesce(x.starts<=cutoff,false)
 from amounts x where x.is_active or x.units<>0 or x.bonuses<>0 or x.penalties<>0 or x.advances<>0 or x.carried<>0
 order by x.name,x.id;
end $$;

create or replace function public.settle_salary_period(p_month date,p_rows jsonb,p_request_id uuid)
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
   select jsonb_agg(p.snapshot-'payroll_formula'-'payout_rounding' order by p.employee_id::text) into actual from public.salary_payouts p where p.batch_id=p_request_id;
   if actual=expected and exists(select 1 from public.salary_batches b where b.id=p_request_id and b.voided_at is null and b.period_month=m0) then return p_request_id;end if;
   raise exception 'Mã giao dịch đã được sử dụng';
 end if;
 select jsonb_agg(to_jsonb(v)||jsonb_build_object('payable_net',(round(v.net_pay::numeric/1000)*1000)::bigint) order by v.employee_id::text),max(v.period_end)
 into actual,cutoff from public.payroll_period_preview(p_month) v
 where v.can_close and v.employee_id in(select (j.value->>'employee_id')::uuid from jsonb_array_elements(p_rows) j);
 if actual is distinct from expected or jsonb_array_length(actual) is distinct from n then raise exception 'Bảng lương đã thay đổi. Tải lại và kiểm tra trước khi chốt.';end if;
 insert into public.salary_batches(id,period_month,period_end,paid_on,created_by)
 values(p_request_id,m0,cutoff,(now() at time zone 'Asia/Ho_Chi_Minh')::date,auth.uid());
 insert into public.salary_payouts(batch_id,employee_id,period_start,period_end,net_pay,paid_amount,carry_out,snapshot)
 select p_request_id,(j->>'employee_id')::uuid,(j->>'period_start')::date,(j->>'period_end')::date,
 (j->>'payable_net')::bigint,greatest((j->>'payable_net')::bigint,0),least((j->>'payable_net')::bigint,0),j||jsonb_build_object('payroll_formula','fixed30_v1','payout_rounding','nearest1000_v1')
 from jsonb_array_elements(actual) j;
 insert into public.audit_logs(entity,entity_id,action,changes) values('salary_batch',p_request_id,'close',jsonb_build_object('rows',actual));
 return p_request_id;
end $$;

create or replace function public.correct_salary_days(p_batch_id uuid,p_changes jsonb,p_request_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare n integer; item record; grp record; p record; rate bigint; denom integer;
 d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; latest_end date;
 current_units numeric; old_total numeric; new_total numeric; original_total numeric; original_base numeric;
 difference bigint; exact_difference bigint; exact_before bigint; correction_id uuid; canonical jsonb; fixed_formula boolean;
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
  fixed_formula:=coalesce(p.snapshot->>'payroll_formula'='fixed30_v1',false);
  denom:=case when p.snapshot->>'salary_type'='monthly' then (case when fixed_formula then 30 else (grp.month_start+interval '1 month')::date-grp.month_start end) else 1 end;
  select coalesce(sum(q.units),0),coalesce(sum(round(rate::numeric*q.units/(case when p.snapshot->>'salary_type'='monthly' then q.ndays else 1 end))),0)
  into original_total,original_base from (
   select sum(a.units) units,((date_trunc('month',a.work_date)+interval '1 month')::date-date_trunc('month',a.work_date)::date) ndays
   from public.attendance a where a.employee_id=p.employee_id and a.work_date between p.period_start and p.period_end
   group by date_trunc('month',a.work_date)
  ) q;
  if fixed_formula then original_base:=round(rate::numeric*original_total/denom);end if;
  if original_total is distinct from (p.snapshot->>'work_units')::numeric or original_base is distinct from (p.snapshot->>'base_pay')::numeric then
   raise exception 'Dữ liệu công gốc không khớp phiếu. Cần đối soát trước khi chỉnh sửa.';end if;
  select coalesce(sum(a.units),0) into old_total from public.salary_effective_attendance a
   where a.employee_id=p.employee_id and a.work_date between greatest(p.period_start,grp.month_start) and least(p.period_end,(grp.month_start+interval '1 month')::date-1);
  new_total:=old_total+grp.change_units;
  if fixed_formula then
   select coalesce(sum(a.units),0) into current_units from public.salary_effective_attendance a
    where a.employee_id=p.employee_id and a.work_date between p.period_start and p.period_end;
   difference:=(round(rate::numeric*(current_units+grp.change_units)/denom)-round(rate::numeric*current_units/denom))::bigint;
  else
   difference:=(round(rate::numeric*new_total/denom)-round(rate::numeric*old_total/denom))::bigint;
  end if;
  exact_difference:=difference;
  if coalesce(p.snapshot->>'payout_rounding'='nearest1000_v1',false) then
   select (p.snapshot->>'net_pay')::bigint+coalesce(sum(coalesce(c.exact_delta_amount,c.delta_amount)),0)::bigint into exact_before
   from public.salary_corrections c where c.batch_id=p_batch_id and c.employee_id=p.employee_id;
   difference:=((round((exact_before+exact_difference)::numeric/1000)-round(exact_before::numeric/1000))*1000)::bigint;
  end if;
  select max(s.period_end) into latest_end from public.salary_payouts s join public.salary_batches b on b.id=s.batch_id where s.employee_id=p.employee_id and b.voided_at is null;
  correction_id:=gen_random_uuid();
  insert into public.salary_corrections(id,batch_id,employee_id,month_start,old_units,new_units,delta_amount,exact_delta_amount,effective_date,created_by)
  values(correction_id,p_batch_id,p.employee_id,grp.month_start,old_total,new_total,difference,exact_difference,greatest(d,latest_end+1),auth.uid());
  insert into public.salary_correction_days(correction_id,work_date,old_units,new_units)
  select correction_id,x.work_date,x.old_units,x.new_units from jsonb_to_recordset(canonical) x(employee_id uuid,work_date date,old_units numeric,new_units numeric)
  where x.employee_id=p.employee_id and date_trunc('month',x.work_date)::date=grp.month_start;
 end loop;
 insert into public.audit_logs(entity,entity_id,action,changes) values('salary_correction',p_request_id,'create',jsonb_build_object('batch_id',p_batch_id,'days',canonical));
 return p_request_id;
end $$;

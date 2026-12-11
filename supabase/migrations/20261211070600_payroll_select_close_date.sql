-- Explicit payroll cutoff; payment date remains the actual Vietnam date.
-- Legacy month RPCs delegate to the same canonical implementation.
CREATE OR REPLACE FUNCTION public.payroll_period_preview_on(p_cutoff date)
 RETURNS TABLE(employee_id uuid, employee_name text, "position" text, salary_type text, salary_amount bigint, days_in_month integer, work_units numeric, base_pay bigint, bonus bigint, penalty bigint, advance_amount bigint, carry_in bigint, net_pay bigint, period_start date, period_end date, can_close boolean)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare cutoff date:=p_cutoff;
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ mới được thao tác' using errcode='42501'; end if;
 if cutoff is null or cutoff>(now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Ngày chốt lương không hợp lệ hoặc ở tương lai';end if;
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
end $function$;
CREATE OR REPLACE FUNCTION public.settle_salary_period_on(p_cutoff date, p_rows jsonb, p_request_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare expected jsonb; actual jsonb; n integer; cutoff date; m0 date:=date_trunc('month',p_cutoff)::date;
begin
 perform public._require_owner();
 if p_cutoff is null or p_cutoff>(now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Ngày chốt lương không hợp lệ hoặc ở tương lai';end if;
 perform pg_advisory_xact_lock(78421931);
 if p_request_id is null or jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Yêu cầu không hợp lệ';end if;
 n:=jsonb_array_length(p_rows);
 if n<1 or n>1000 then raise exception 'Chọn nhân viên';end if;
 select jsonb_agg(t.value order by t.value->>'employee_id') into expected from jsonb_array_elements(p_rows) t;
 if exists(select 1 from public.salary_batches where id=p_request_id) then
   select jsonb_agg(p.snapshot-'payroll_formula'-'payout_rounding' order by p.employee_id::text) into actual from public.salary_payouts p where p.batch_id=p_request_id;
   if actual=expected and exists(select 1 from public.salary_batches b where b.id=p_request_id and b.voided_at is null and b.period_month=m0 and b.period_end=p_cutoff) then return p_request_id;end if;
   raise exception 'Mã giao dịch đã được sử dụng';
 end if;
 select jsonb_agg(to_jsonb(v)||jsonb_build_object('payable_net',(round(v.net_pay::numeric/1000)*1000)::bigint) order by v.employee_id::text),max(v.period_end)
 into actual,cutoff from public.payroll_period_preview_on(p_cutoff) v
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
end $function$;
revoke all on function public.payroll_period_preview_on(date) from public, anon, service_role;
revoke all on function public.settle_salary_period_on(date,jsonb,uuid) from public, anon, service_role;
grant execute on function public.payroll_period_preview_on(date) to authenticated;
grant execute on function public.settle_salary_period_on(date,jsonb,uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.payroll_period_preview(p_month date)
 RETURNS TABLE(employee_id uuid, employee_name text, "position" text, salary_type text, salary_amount bigint, days_in_month integer, work_units numeric, base_pay bigint, bonus bigint, penalty bigint, advance_amount bigint, carry_in bigint, net_pay bigint, period_start date, period_end date, can_close boolean)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare m0 date:=date_trunc('month',p_month)::date;
 cutoff date:=least((m0+interval '1 month')::date-1,(now() at time zone 'Asia/Ho_Chi_Minh')::date);
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ mới được thao tác' using errcode='42501'; end if;
 if p_month is null or m0>cutoff then raise exception 'Tháng không hợp lệ';end if;
 return query select * from public.payroll_period_preview_on(cutoff);
end $function$;
CREATE OR REPLACE FUNCTION public.settle_salary_period(p_month date, p_rows jsonb, p_request_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m0 date:=date_trunc('month',p_month)::date; cutoff date;
begin
 perform public._require_owner();
 perform pg_advisory_xact_lock(78421931);
 if p_month is null or m0>(now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Tháng không hợp lệ';end if;
 -- Existing requests retain their original cutoff on an idempotent retry.
 select b.period_end into cutoff from public.salary_batches b where b.id=p_request_id and b.period_month=m0;
 cutoff:=coalesce(cutoff,least((m0+interval '1 month')::date-1,(now() at time zone 'Asia/Ho_Chi_Minh')::date));
 return public.settle_salary_period_on(cutoff,p_rows,p_request_id);
end $function$;
notify pgrst, 'reload schema';

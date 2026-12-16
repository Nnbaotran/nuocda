-- Date-aware salary advance and safe deletion, with canonical payroll/cash locks.
create function public.record_salary_advance_on(p_employee_id uuid,p_amount bigint,p_request_id uuid,p_paid_on date) returns uuid
language plpgsql security definer set search_path='' as $$
declare d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; last_end date; eff date;
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421931);
 if p_request_id is null or p_amount is null or p_amount<=0 or p_amount>10000000000 or p_paid_on is null or p_paid_on<date '2000-01-01' or p_paid_on>d then raise exception 'Ngày hoặc số tiền không hợp lệ';end if;
 if exists(select 1 from public.salary_advances a where a.id=p_request_id) then
  if exists(select 1 from public.salary_advances a where a.id=p_request_id and a.employee_id=p_employee_id and a.amount=p_amount and a.paid_on=p_paid_on) then return p_request_id;end if;
  raise exception 'Mã giao dịch đã được sử dụng';
 end if;
 if exists(select 1 from public.audit_logs where entity='salary_advance' and entity_id=p_request_id and action='delete') then raise exception 'Khoản ứng đã xoá; không ghi lại yêu cầu cũ';end if;
 if not exists(select 1 from public.employees where id=p_employee_id and is_active) then raise exception 'Nhân viên không hoạt động';end if;
 select max(p.period_end) into last_end from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id where p.employee_id=p_employee_id and b.voided_at is null;
 if p_paid_on<d and p_paid_on<=last_end then raise exception 'Ngày ứng thuộc kỳ lương đã chốt';end if;
 eff:=greatest(p_paid_on,coalesce(last_end+1,p_paid_on));
 insert into public.salary_advances(id,employee_id,paid_on,effective_date,amount,created_by) values(p_request_id,p_employee_id,p_paid_on,eff,p_amount,auth.uid());
 insert into public.audit_logs(entity,entity_id,action,changes) values('salary_advance',p_request_id,'create',jsonb_build_object('employee_id',p_employee_id,'amount',p_amount,'paid_on',p_paid_on,'effective_date',eff));
 return p_request_id;
end $$;
-- Preserve the old API for already installed clients and idempotent retries.
create or replace function public.record_salary_advance(p_employee_id uuid,p_amount bigint,p_request_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare d date;
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421931);
 select paid_on into d from public.salary_advances where id=p_request_id;
 return public.record_salary_advance_on(p_employee_id,p_amount,p_request_id,coalesce(d,(now() at time zone 'Asia/Ho_Chi_Minh')::date));
end $$;
create function public.delete_salary_advance(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare a public.salary_advances%rowtype; allocation jsonb;
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421931);perform pg_advisory_xact_lock(78421932);
 select * into a from public.salary_advances where id=p_id for update;
 if not found then
  if exists(select 1 from public.audit_logs where entity='salary_advance' and entity_id=p_id and action='delete') then return;end if;
  raise exception 'Không tìm thấy khoản ứng';
 end if;
 if exists(select 1 from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id where p.employee_id=a.employee_id and b.voided_at is null and a.effective_date<=p.period_end) then raise exception 'Khoản ứng đã thuộc kỳ lương chốt; không thể xoá';end if;
 select to_jsonb(c) into allocation from public.cash_allocations c where source_kind='advance' and source_id=p_id;
 delete from public.cash_allocations where source_kind='advance' and source_id=p_id;
 delete from public.salary_advances where id=p_id;
 insert into public.audit_logs(entity,entity_id,action,changes) values('salary_advance',p_id,'delete',jsonb_build_object('before',to_jsonb(a),'allocation',allocation,'actor',auth.uid()));
end $$;
revoke all on function public.record_salary_advance_on(uuid,bigint,uuid,date),public.delete_salary_advance(uuid),public.record_salary_advance(uuid,bigint,uuid) from public,anon,service_role;
grant execute on function public.record_salary_advance_on(uuid,bigint,uuid,date),public.delete_salary_advance(uuid),public.record_salary_advance(uuid,bigint,uuid) to authenticated;
notify pgrst,'reload schema';

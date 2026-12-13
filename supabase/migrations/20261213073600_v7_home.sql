-- V7 dashboard read-only bundles. Preserve RLS and canonical payroll calculations.
create function public.v7_home_tasks(p_day date) returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'Không có quyền truy cập' using errcode='42501';end if;
 if p_day is null or p_day>(now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Ngày không hợp lệ';end if;
 return jsonb_build_object(
 'employees',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'is_active',e.is_active) order by e.is_active desc,e.name) from public.employees e),'[]'::jsonb),
 'attendance',coalesce(public.salary_attendance_effective(p_day,p_day),'[]'::jsonb),
 'locks',coalesce((select jsonb_agg(jsonb_build_object('employee_id',p.employee_id,'period_start',p.period_start,'period_end',p.period_end)) from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id where b.voided_at is null and p.period_end>=p_day),'[]'::jsonb),
 'payrollCount',(select count(*) from public.payroll_period_preview_on(p_day) where can_close));
end $$;
create function public.v7_home_schedule(p_day date) returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'Không có quyền truy cập' using errcode='42501';end if;
 if p_day is null or p_day>(now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Ngày không hợp lệ';end if;
 return jsonb_build_object('pay',public.v4_payroll_reminder_get(),'due',(select count(*) from jsonb_array_elements(public.v4_recurring_list()) v where (v->>'active')::boolean and (v->>'next_due')::date<=p_day));
end $$;
revoke all on function public.v7_home_tasks(date),public.v7_home_schedule(date) from public,anon,service_role;
grant execute on function public.v7_home_tasks(date),public.v7_home_schedule(date) to authenticated;
notify pgrst,'reload schema';

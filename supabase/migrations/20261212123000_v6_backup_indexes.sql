-- V6 owner-only, consistent data snapshot. No financial writer changed.
create index if not exists production_days_product_id_idx on public.production_days(product_id);
create index if not exists salary_correction_requests_batch_id_idx on public.salary_correction_requests(batch_id);
create function public.v6_backup_snapshot() returns text
language plpgsql stable security definer set search_path='' as $$
declare payload jsonb; result text;
begin
 perform public._require_owner();
 select jsonb_build_object('profiles',coalesce((select jsonb_agg(to_jsonb(x)) from public.profiles x),'[]'::jsonb),
'products',coalesce((select jsonb_agg(to_jsonb(x)) from public.products x),'[]'::jsonb),
'employees',coalesce((select jsonb_agg(to_jsonb(x)) from public.employees x),'[]'::jsonb),
'customers',coalesce((select jsonb_agg(to_jsonb(x)) from public.customers x),'[]'::jsonb),
'customer_prices',coalesce((select jsonb_agg(to_jsonb(x)) from public.customer_prices x),'[]'::jsonb),
'orders',coalesce((select jsonb_agg(to_jsonb(x)) from public.orders x),'[]'::jsonb),
'order_items',coalesce((select jsonb_agg(to_jsonb(x)) from public.order_items x),'[]'::jsonb),
'payments',coalesce((select jsonb_agg(to_jsonb(x)) from public.payments x),'[]'::jsonb),
'expenses',coalesce((select jsonb_agg(to_jsonb(x)) from public.expenses x),'[]'::jsonb),
'attendance',coalesce((select jsonb_agg(to_jsonb(x)) from public.attendance x),'[]'::jsonb),
'payroll',coalesce((select jsonb_agg(to_jsonb(x)) from public.payroll x),'[]'::jsonb),
'salary_adjustments',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_adjustments x),'[]'::jsonb),
'salary_advances',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_advances x),'[]'::jsonb),
'salary_batches',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_batches x),'[]'::jsonb),
'salary_payouts',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_payouts x),'[]'::jsonb),
'salary_corrections',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_corrections x),'[]'::jsonb),
'salary_correction_days',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_correction_days x),'[]'::jsonb),
'salary_correction_requests',coalesce((select jsonb_agg(to_jsonb(x)) from public.salary_correction_requests x),'[]'::jsonb),
'cash_opening',coalesce((select jsonb_agg(to_jsonb(x)) from public.cash_opening x),'[]'::jsonb),
'cash_allocations',coalesce((select jsonb_agg(to_jsonb(x)) from public.cash_allocations x),'[]'::jsonb),
'cash_manual',coalesce((select jsonb_agg(to_jsonb(x)) from public.cash_manual x),'[]'::jsonb),
'order_drafts',coalesce((select jsonb_agg(to_jsonb(x)) from public.order_drafts x),'[]'::jsonb),
'order_draft_revisions',coalesce((select jsonb_agg(to_jsonb(x)) from public.order_draft_revisions x),'[]'::jsonb),
'order_create_requests',coalesce((select jsonb_agg(to_jsonb(x)) from public.order_create_requests x),'[]'::jsonb),
'payroll_reminder_config',coalesce((select jsonb_agg(to_jsonb(x)) from public.payroll_reminder_config x),'[]'::jsonb),
'recurring_expenses',coalesce((select jsonb_agg(to_jsonb(x)) from public.recurring_expenses x),'[]'::jsonb),
'recurring_expense_occurrences',coalesce((select jsonb_agg(to_jsonb(x)) from public.recurring_expense_occurrences x),'[]'::jsonb),
'production_days',coalesce((select jsonb_agg(to_jsonb(x)) from public.production_days x),'[]'::jsonb),
'delivery_trips',coalesce((select jsonb_agg(to_jsonb(x)) from public.delivery_trips x),'[]'::jsonb),
'delivery_trip_orders',coalesce((select jsonb_agg(to_jsonb(x)) from public.delivery_trip_orders x),'[]'::jsonb),
'audit_logs',coalesce((select jsonb_agg(to_jsonb(x)) from public.audit_logs x),'[]'::jsonb)) into payload;
 result:=jsonb_build_object('format','lexuan-data-v1','created_at',now(),'tables',payload,'counts',(select jsonb_object_agg(k,jsonb_array_length(v)) from jsonb_each(payload) e(k,v)))::text;
 if octet_length(result)>16777216 then raise exception 'Dữ liệu vượt 16 MiB; cần sao lưu bằng công cụ quản trị PostgreSQL';end if;
 return result;
end $$;
revoke all on function public.v6_backup_snapshot() from public,anon,service_role;
grant execute on function public.v6_backup_snapshot() to authenticated;
notify pgrst,'reload schema';

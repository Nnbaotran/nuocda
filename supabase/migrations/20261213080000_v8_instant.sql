-- V8 read-only invoker functions: row fingerprints include all projected values; authoritative ID list handles deletion.
create function public.v8_list_delta(p_kind text,p_known jsonb) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if not public.is_owner() then raise exception 'Không có quyền truy cập' using errcode='42501';end if;
 if p_kind is null or p_kind not in ('products','customers') or p_known is null or jsonb_typeof(p_known)<>'object' or octet_length(p_known::text)>150000 or (select count(*) from jsonb_object_keys(p_known))>1000 then raise exception 'Danh sách đồng bộ không hợp lệ';end if;
 with source as (
 select id,is_active,name,to_jsonb(p) row from (select id,sku,name,unit,price,note,is_active,updated_at from public.products where p_kind='products')p
 union all
 select id,is_active,name,to_jsonb(c) row from (select id,name,phone,address,note,is_active,created_at,opening_debt,opening_debt_date,reminder_days from public.customers where p_kind='customers')c
 ), versions as (select *,encode(sha256(convert_to(row::text,'UTF8')),'hex') version from source)
 select jsonb_build_object('ids',coalesce(jsonb_agg(id order by is_active desc,name,id),'[]'::jsonb),'changed',coalesce(jsonb_agg(jsonb_build_object('row',row,'version',version) order by is_active desc,name,id) filter(where p_known->>id::text is distinct from version),'[]'::jsonb)) into result from versions;
 return result;
end $$;
create function public.v8_attendance(p_from date,p_to date) returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'Không có quyền truy cập' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'Khoảng ngày không hợp lệ';end if;
 return jsonb_build_object('emps',coalesce((select jsonb_agg(to_jsonb(e) order by e.is_active desc,e.name,e.id) from (select id,name,phone,position,salary_type,salary_amount,note,is_active from public.employees)e),'[]'::jsonb),'recs',coalesce(public.salary_attendance_effective(p_from,p_to),'[]'::jsonb),'locks',coalesce((select jsonb_agg(jsonb_build_object('employee_id',p.employee_id,'period_start',p.period_start,'period_end',p.period_end,'salary_batches',jsonb_build_object('voided_at',b.voided_at))) from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id where b.voided_at is null and p.period_end>=p_from),'[]'::jsonb));
end $$;
create function public.v8_payroll(p_cutoff date,p_from date,p_to date) returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'Không có quyền truy cập' using errcode='42501';end if;
 if p_cutoff is null or p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'Khoảng ngày không hợp lệ';end if;
 return jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(r)) from public.payroll_period_preview_on(p_cutoff) r),'[]'::jsonb),
 'adjustments',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'employee_id',a.employee_id,'adj_date',a.adj_date,'kind',a.kind,'amount',a.amount,'reason',a.reason,'employees',jsonb_build_object('name',e.name)) order by a.adj_date,a.id) from public.salary_adjustments a join public.employees e on e.id=a.employee_id where a.adj_date between p_from and p_to),'[]'::jsonb),
 'advances',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'employee_id',a.employee_id,'paid_on',a.paid_on,'effective_date',a.effective_date,'amount',a.amount,'employees',jsonb_build_object('name',e.name)) order by a.paid_on desc,a.id) from public.salary_advances a join public.employees e on e.id=a.employee_id where a.paid_on between p_from and p_to),'[]'::jsonb),
 'locks',coalesce((select jsonb_agg(jsonb_build_object('employee_id',p.employee_id,'period_start',p.period_start,'period_end',p.period_end,'salary_batches',jsonb_build_object('voided_at',b.voided_at))) from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id where b.voided_at is null and p.period_end>=p_from),'[]'::jsonb));
end $$;
create function public.v8_order_detail(p_id uuid) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if not public.is_owner() then raise exception 'Không có quyền truy cập' using errcode='42501';end if;
 select jsonb_build_object('id',o.id,'code',o.code,'order_date',o.order_date,'status',o.status,'total',o.total,'paid',o.paid,'note',o.note,'cancel_reason',o.cancel_reason,'customer_id',o.customer_id,'customers',jsonb_build_object('name',c.name),'created_at',o.created_at,'cancelled_at',o.cancelled_at,
 'items',coalesce((select jsonb_agg(to_jsonb(i) order by i.position) from (select product_id,product_name,unit,quantity,unit_price,line_total,position from public.order_items where order_id=o.id)i),'[]'::jsonb),
 'logs',coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at desc) from (select action,changes,created_at from public.audit_logs where entity='order' and entity_id=o.id)l),'[]'::jsonb))
 into result from public.orders o left join public.customers c on c.id=o.customer_id where o.id=p_id;
 return result;
end $$;
revoke all on function public.v8_list_delta(text,jsonb),public.v8_attendance(date,date),public.v8_payroll(date,date,date),public.v8_order_detail(uuid) from public,anon,service_role;
grant execute on function public.v8_list_delta(text,jsonb),public.v8_attendance(date,date),public.v8_payroll(date,date,date),public.v8_order_detail(uuid) to authenticated;
notify pgrst,'reload schema';

-- Remove canceled salary batches from the visible history without destroying accounting/audit data or replay keys.
alter table public.salary_batches add column if not exists history_deleted_at timestamptz;
alter table public.salary_batches add constraint salary_batches_history_deleted_requires_void
 check (history_deleted_at is null or voided_at is not null);
create or replace function public.delete_voided_salary_batch(p_batch_id uuid)
returns void language plpgsql security definer set search_path to ''
as $function$
declare v_voided timestamptz; v_deleted timestamptz;
begin
 perform public._require_owner();
 perform pg_advisory_xact_lock(78421931);
 select b.voided_at,b.history_deleted_at into v_voided,v_deleted from public.salary_batches b where b.id=p_batch_id;
 if not found then raise exception 'Phiếu chốt lương không tồn tại';end if;
 if v_voided is null then raise exception 'Phải hủy phiếu trước khi xóa';end if;
 if v_deleted is not null then return;end if;
 update public.salary_batches set history_deleted_at=now() where id=p_batch_id;
 insert into public.audit_logs(entity,entity_id,action,changes)
 values('salary_batch',p_batch_id,'delete_history',jsonb_build_object('voided_at',v_voided,'actor',auth.uid()));
end $function$;
revoke all on function public.delete_voided_salary_batch(uuid) from public, anon, service_role;
grant execute on function public.delete_voided_salary_batch(uuid) to authenticated;
notify pgrst,'reload schema';

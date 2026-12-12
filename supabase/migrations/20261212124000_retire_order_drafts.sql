-- Retire persisted drafts without deleting historical data or replay records.
lock table public.order_drafts in access exclusive mode;
do $$ begin if exists(select 1 from public.order_drafts) then raise exception 'Existing draft requires review'; end if; end $$;
revoke execute on function public.order_draft_save(uuid,uuid,uuid,jsonb,text),public.order_draft_discard(uuid,uuid),public.order_draft_get(uuid),public.order_draft_list() from public,anon,authenticated;
notify pgrst,'reload schema';

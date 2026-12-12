-- V2.1: correct manually entered figures without changing source transactions.
create function public.cashbook_edit_opening(p_old_date date,p_old_cash bigint,p_old_bank bigint,p_date date,p_cash bigint,p_bank bigint)
returns void language plpgsql security definer set search_path='' as $$
declare o public.cash_opening%rowtype;
begin
 perform public._require_owner();
 perform pg_advisory_xact_lock(78421932);
 if p_date is null or p_date>(now() at time zone 'Asia/Ho_Chi_Minh')::date or p_cash is null or p_bank is null or p_cash not between 0 and 1000000000000 or p_bank not between 0 and 1000000000000 then raise exception 'Số dư đầu kỳ không hợp lệ';end if;
 select * into o from public.cash_opening where singleton;
 if not found then raise exception 'Chưa thiết lập số dư';end if;
 if (o.start_on,o.cash,o.bank) is not distinct from (p_date,p_cash,p_bank) then return;end if;
 if (o.start_on,o.cash,o.bank) is distinct from (p_old_date,p_old_cash,p_old_bank) then raise exception 'Số dư đã thay đổi. Tải lại sổ quỹ.';end if;
 if exists(select 1 from public.cash_manual where voided_at is null and event_date<p_date) then raise exception 'Ngày bắt đầu không được sau giao dịch nhập tay còn hiệu lực';end if;
 update public.cash_opening set start_on=p_date,cash=p_cash,bank=p_bank where singleton;
 insert into public.audit_logs(entity,entity_id,action,changes) values('cashbook',md5('cashbook-opening')::uuid,'edit_opening',jsonb_build_object('before',jsonb_build_object('start_on',o.start_on,'cash',o.cash,'bank',o.bank),'after',jsonb_build_object('start_on',p_date,'cash',p_cash,'bank',p_bank),'actor',auth.uid()));
end $$;
create function public.cashbook_edit_movement(p_id uuid,p_old_date date,p_old_kind text,p_old_account text,p_old_amount bigint,p_old_note text,p_date date,p_account text,p_amount bigint,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare m public.cash_manual%rowtype;
begin
 perform public._require_owner();
 perform pg_advisory_xact_lock(78421932);
 if p_date is null or p_date>(now() at time zone 'Asia/Ho_Chi_Minh')::date or p_account is null or p_account not in ('cash','bank') or p_amount is null or p_amount not between 1 and 10000000000 or p_note is null or length(trim(p_note)) not between 1 and 300 then raise exception 'Giao dịch không hợp lệ';end if;
 if not exists(select 1 from public.cash_opening where singleton and start_on<=p_date) then raise exception 'Ngày giao dịch không được trước ngày bắt đầu';end if;
 select * into m from public.cash_manual where id=p_id;
 if not found or m.voided_at is not null then raise exception 'Giao dịch không tồn tại hoặc đã hủy';end if;
 if (m.kind,m.event_date,m.account,m.amount,m.note) is not distinct from (p_old_kind,p_date,p_account,p_amount,trim(p_note)) then return;end if;
 if (m.kind,m.event_date,m.account,m.amount,m.note) is distinct from (p_old_kind,p_old_date,p_old_account,p_old_amount,p_old_note) then raise exception 'Giao dịch đã thay đổi. Tải lại sổ quỹ.';end if;
 update public.cash_manual set event_date=p_date,account=p_account,amount=p_amount,note=trim(p_note) where id=p_id;
 insert into public.audit_logs(entity,entity_id,action,changes) values('cashbook',p_id,'edit_movement',jsonb_build_object('before',to_jsonb(m),'after',jsonb_build_object('event_date',p_date,'kind',m.kind,'account',p_account,'amount',p_amount,'note',trim(p_note)),'actor',auth.uid()));
end $$;
revoke all on function public.cashbook_edit_opening(date,bigint,bigint,date,bigint,bigint),public.cashbook_edit_movement(uuid,date,text,text,bigint,text,date,text,bigint,text) from public,anon,service_role;
grant execute on function public.cashbook_edit_opening(date,bigint,bigint,date,bigint,bigint),public.cashbook_edit_movement(uuid,date,text,text,bigint,text,date,text,bigint,text) to authenticated;
notify pgrst,'reload schema';

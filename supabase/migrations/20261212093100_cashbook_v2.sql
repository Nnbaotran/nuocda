-- V2 cash ledger: source-derived movements, explicit account attribution, opening balances.
-- No historical payment method or opening balance is inferred.
create table public.cash_opening (
 singleton boolean primary key default true check(singleton),
 start_on date not null,
 cash bigint not null check(cash>=0),
 bank bigint not null check(bank>=0),
 created_at timestamptz not null default now(),
 created_by uuid not null
);
create table public.cash_allocations (
 source_kind text not null check(source_kind in ('sale','debt','expense','advance','salary','legacy_salary')),
 source_id uuid not null,
 event_date date not null,
 amount bigint not null check(amount<>0),
 account text not null check(account in ('cash','bank')),
 updated_at timestamptz not null default now(),
 updated_by uuid not null,
 primary key(source_kind,source_id)
);
create table public.cash_manual (
 id uuid primary key,
 event_date date not null,
 kind text not null check(kind in ('in','out','transfer')),
 account text not null check(account in ('cash','bank')),
 amount bigint not null check(amount between 1 and 10000000000),
 note text not null check(length(trim(note)) between 1 and 300),
 created_at timestamptz not null default now(),
 created_by uuid not null,
 voided_at timestamptz,
 void_reason text
);
alter table public.cash_opening enable row level security;
alter table public.cash_allocations enable row level security;
alter table public.cash_manual enable row level security;
revoke all on public.cash_opening,public.cash_allocations,public.cash_manual from public,anon,authenticated,service_role;

create view public.cash_source_events with(security_invoker=true) as
 select 'sale'::text kind,o.id source_id,(o.order_date at time zone 'Asia/Ho_Chi_Minh')::date event_date,o.paid amount,('Bán hàng · '||o.code)::text label
 from public.orders o where o.status='active' and o.paid>0
 union all select 'debt',p.id,p.paid_on,p.amount,'Thu công nợ · '||coalesce(c.name,'') from public.payments p join public.customers c on c.id=p.customer_id where p.status='active' and p.amount>0
 union all select 'expense',e.id,e.expense_date,-e.amount,'Chi phí · '||e.category||case when coalesce(e.note,'')='' then '' else ' · '||e.note end from public.expenses e where e.amount>0
 union all select 'advance',a.id,a.paid_on,-a.amount,'Ứng lương · '||coalesce(e.name,'') from public.salary_advances a join public.employees e on e.id=a.employee_id where a.amount>0
 union all select 'salary',b.id,b.paid_on,-sum(p.paid_amount)::bigint,'Chốt lương · kỳ đến '||b.period_end::text from public.salary_batches b join public.salary_payouts p on p.batch_id=b.id where b.voided_at is null group by b.id,b.paid_on,b.period_end having sum(p.paid_amount)>0
 union all select 'legacy_salary',p.id,p.month,-p.net_pay,'Lương lịch sử · '||p.employee_name from public.payroll p where p.net_pay>0;
revoke all on public.cash_source_events from public,anon,authenticated,service_role;

create view public.cash_ledger_events with(security_invoker=true) as
 select s.kind,s.source_id,s.event_date,s.amount,s.label,coalesce(a.account,'unassigned') account
 from public.cash_source_events s left join public.cash_allocations a on a.source_kind=s.kind and a.source_id=s.source_id and a.event_date=s.event_date and a.amount=s.amount
 union all select 'manual_'||m.kind,m.id,m.event_date,case when m.kind='in' then m.amount else -m.amount end,m.note,m.account from public.cash_manual m where m.voided_at is null
 union all select 'manual_transfer_in',m.id,m.event_date,m.amount,m.note,case when m.account='cash' then 'bank' else 'cash' end from public.cash_manual m where m.voided_at is null and m.kind='transfer';
revoke all on public.cash_ledger_events from public,anon,authenticated,service_role;

create function public.cashbook_overview(p_from date,p_to date,p_page integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare opening public.cash_opening%rowtype; totals jsonb; balances jsonb; rows jsonb; n bigint; today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 perform public._require_owner();
 if p_from is null or p_to is null or p_to<p_from or p_to>today or p_to-p_from>366 or p_page is null or p_page not between 0 and 100000 then raise exception 'Khoảng ngày hoặc trang không hợp lệ';end if;
 select * into opening from public.cash_opening where singleton;
 select jsonb_build_object('in',coalesce(sum(amount) filter(where amount>0 and kind not like 'manual_transfer%'),0),'out',-coalesce(sum(amount) filter(where amount<0 and kind not like 'manual_transfer%'),0),'net',coalesce(sum(amount),0),'unassigned_count',count(*) filter(where account='unassigned')) into totals from public.cash_ledger_events where event_date between p_from and p_to;
 if opening.start_on is not null and p_to>=opening.start_on then
  select jsonb_build_object('cash',opening.cash+coalesce(sum(amount) filter(where account='cash'),0),'bank',opening.bank+coalesce(sum(amount) filter(where account='bank'),0),'unassigned_net',coalesce(sum(amount) filter(where account='unassigned'),0),'unassigned_count',count(*) filter(where account='unassigned')) into balances from public.cash_ledger_events where event_date between opening.start_on and p_to;
 end if;
 select count(*) into n from public.cash_ledger_events where event_date between p_from and p_to;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.event_date desc,x.kind,x.source_id),'[]'::jsonb) into rows from (select * from public.cash_ledger_events where event_date between p_from and p_to order by event_date desc,kind,source_id limit 50 offset p_page*50) x;
 return jsonb_build_object('opening',case when opening.start_on is null then null else jsonb_build_object('start_on',opening.start_on,'cash',opening.cash,'bank',opening.bank) end,'balances',balances,'totals',totals,'rows',rows,'count',n);
end $$;

create function public.cashbook_set_opening(p_start date,p_cash bigint,p_bank bigint)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform public._require_owner();
 perform pg_advisory_xact_lock(78421932);
 if p_start is null or p_start>(now() at time zone 'Asia/Ho_Chi_Minh')::date or p_cash is null or p_bank is null or p_cash not between 0 and 1000000000000 or p_bank not between 0 and 1000000000000 then raise exception 'Số dư đầu kỳ không hợp lệ';end if;
 if exists(select 1 from public.cash_opening where singleton) then
  if exists(select 1 from public.cash_opening where singleton and start_on=p_start and cash=p_cash and bank=p_bank) then return;end if;
  raise exception 'Đã thiết lập số dư đầu kỳ. Không được ghi đè.';
 end if;
 insert into public.cash_opening(start_on,cash,bank,created_by) values(p_start,p_cash,p_bank,auth.uid());
 insert into public.audit_logs(entity,entity_id,action,changes) values('cashbook',md5('cashbook-opening')::uuid,'opening',jsonb_build_object('start_on',p_start,'cash',p_cash,'bank',p_bank));
end $$;

create function public.cashbook_classify(p_kind text,p_id uuid,p_date date,p_amount bigint,p_account text)
returns void language plpgsql security definer set search_path='' as $$
declare s public.cash_source_events%rowtype;
begin
 perform public._require_owner();
 perform pg_advisory_xact_lock(78421932);
 if p_account is null or p_account not in ('cash','bank') then raise exception 'Chọn quỹ hợp lệ';end if;
 select * into s from public.cash_source_events where kind=p_kind and source_id=p_id;
 if not found or s.event_date is distinct from p_date or s.amount is distinct from p_amount then raise exception 'Giao dịch đã thay đổi. Tải lại sổ quỹ.';end if;
 insert into public.cash_allocations(source_kind,source_id,event_date,amount,account,updated_by) values(p_kind,p_id,p_date,p_amount,p_account,auth.uid())
 on conflict(source_kind,source_id) do update set event_date=excluded.event_date,amount=excluded.amount,account=excluded.account,updated_by=excluded.updated_by,updated_at=now()
 where (cash_allocations.event_date,cash_allocations.amount,cash_allocations.account) is distinct from (excluded.event_date,excluded.amount,excluded.account);
 if found then insert into public.audit_logs(entity,entity_id,action,changes) values('cashbook',p_id,'classify',jsonb_build_object('kind',p_kind,'account',p_account,'amount',p_amount,'date',p_date));end if;
end $$;

create function public.cashbook_add(p_id uuid,p_date date,p_kind text,p_account text,p_amount bigint,p_note text)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform public._require_owner();
 perform pg_advisory_xact_lock(78421932);
 if p_id is null or p_date is null or p_date>(now() at time zone 'Asia/Ho_Chi_Minh')::date or p_kind is null or p_kind not in ('in','out','transfer') or p_account is null or p_account not in ('cash','bank') or p_amount is null or p_amount not between 1 and 10000000000 or p_note is null or length(trim(p_note)) not between 1 and 300 then raise exception 'Giao dịch không hợp lệ';end if;
 if not exists(select 1 from public.cash_opening where singleton and start_on<=p_date) then raise exception 'Thiết lập số dư đầu kỳ trước; ngày giao dịch không được trước ngày bắt đầu';end if;
 if exists(select 1 from public.cash_manual where id=p_id) then
  if exists(select 1 from public.cash_manual where id=p_id and event_date=p_date and kind=p_kind and account=p_account and amount=p_amount and note=trim(p_note) and voided_at is null) then return;end if;
  raise exception 'Mã giao dịch đã được sử dụng';
 end if;
 insert into public.cash_manual(id,event_date,kind,account,amount,note,created_by) values(p_id,p_date,p_kind,p_account,p_amount,trim(p_note),auth.uid());
 insert into public.audit_logs(entity,entity_id,action,changes) values('cashbook',p_id,'add',jsonb_build_object('kind',p_kind,'account',p_account,'amount',p_amount,'date',p_date));
end $$;

create function public.cashbook_void(p_id uuid,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform public._require_owner();
 perform pg_advisory_xact_lock(78421932);
 if p_reason is null or length(trim(p_reason)) not between 1 and 300 then raise exception 'Nhập lý do hủy';end if;
 if not exists(select 1 from public.cash_manual where id=p_id) then raise exception 'Chỉ hủy giao dịch nhập riêng tại Sổ quỹ';end if;
 update public.cash_manual set voided_at=now(),void_reason=trim(p_reason) where id=p_id and voided_at is null;
 if found then insert into public.audit_logs(entity,entity_id,action,changes) values('cashbook',p_id,'void',jsonb_build_object('reason',trim(p_reason)));end if;
end $$;
revoke all on function public.cashbook_overview(date,date,integer),public.cashbook_set_opening(date,bigint,bigint),public.cashbook_classify(text,uuid,date,bigint,text),public.cashbook_add(uuid,date,text,text,bigint,text),public.cashbook_void(uuid,text) from public,anon,service_role;
grant execute on function public.cashbook_overview(date,date,integer),public.cashbook_set_opening(date,bigint,bigint),public.cashbook_classify(text,uuid,date,bigint,text),public.cashbook_add(uuid,date,text,text,bigint,text),public.cashbook_void(uuid,text) to authenticated;
notify pgrst,'reload schema';

-- V4: explicit reminders and recurring expense schedules; no automatic financial writes.
create table public.payroll_reminder_config (
 singleton boolean primary key default true check(singleton),
 day_of_month integer not null check(day_of_month between 0 and 31),
 effective_month date not null,
 revision uuid not null,
 updated_by uuid not null
);
create table public.recurring_expenses (
 id uuid primary key,
 category text not null check(category in ('electricity','water','fuel','transport','repair','other')),
 amount bigint not null check(amount between 1 and 10000000000),
 note text not null check(length(trim(note)) between 1 and 300),
 anchor_day integer not null check(anchor_day between 1 and 31),
 next_due date not null,
 active boolean not null default true,
 revision uuid not null,
 created_by uuid not null,
 updated_at timestamptz not null default now()
);
create table public.recurring_expense_occurrences (
 template_id uuid not null references public.recurring_expenses(id) on delete restrict,
 due_on date not null,
 expense_id uuid,
 amount bigint,
 paid_on date,
 note text,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 primary key(template_id,due_on),
 check((expense_id is null and amount is null and paid_on is null) or (expense_id is not null and amount>0 and paid_on is not null))
);
alter table public.payroll_reminder_config enable row level security;
alter table public.recurring_expenses enable row level security;
alter table public.recurring_expense_occurrences enable row level security;
revoke all on public.payroll_reminder_config,public.recurring_expenses,public.recurring_expense_occurrences from public,anon,authenticated,service_role;
create function public.v4_month_day(p_month date,p_day integer) returns date
language sql immutable set search_path='' as $$
 select least((date_trunc('month',p_month)::date+(p_day-1)),(date_trunc('month',p_month)+interval '1 month - 1 day')::date)
$$;
revoke all on function public.v4_month_day(date,integer) from public,anon,authenticated,service_role;
create function public.v4_payroll_reminder_get() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c public.payroll_reminder_config%rowtype; d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; due date; n bigint:=0;
begin
 perform public._require_owner();
 select * into c from public.payroll_reminder_config where singleton;
 if not found then return jsonb_build_object('day',0,'revision',null,'due',null,'count',0);end if;
 if c.day_of_month>0 then
   due:=public.v4_month_day(d,c.day_of_month);
   if due>d then due:=public.v4_month_day((d-interval '1 month')::date,c.day_of_month);end if;
   if due<c.effective_month then due:=null;end if;
   if due is not null then select count(*) into n from public.payroll_period_preview_on(due) p where p.can_close;end if;
 end if;
 return jsonb_build_object('day',c.day_of_month,'revision',c.revision,'due',due,'count',n);
end $$;
create function public.v4_payroll_reminder_set(p_day integer,p_expected uuid,p_revision uuid) returns void
language plpgsql security definer set search_path='' as $$
declare c public.payroll_reminder_config%rowtype;
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421934);
 if p_day is null or p_day not between 0 and 31 or p_revision is null or p_revision=p_expected then raise exception 'Ngày nhắc không hợp lệ';end if;
 select * into c from public.payroll_reminder_config where singleton;
 if c.revision=p_revision and c.day_of_month=p_day then return;end if;
 if c.revision is distinct from p_expected then raise exception 'Lịch nhắc đã thay đổi. Tải lại.';end if;
 insert into public.payroll_reminder_config(singleton,day_of_month,effective_month,revision,updated_by)
 values(true,p_day,date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')::date,p_revision,auth.uid())
 on conflict(singleton) do update set day_of_month=excluded.day_of_month,effective_month=excluded.effective_month,revision=excluded.revision,updated_by=excluded.updated_by;
end $$;
create function public.v4_recurring_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform public._require_owner();
 return coalesce((select jsonb_agg(to_jsonb(t)-'created_by' order by t.active desc,t.next_due,t.id) from public.recurring_expenses t),'[]'::jsonb);
end $$;
create function public.v4_recurring_save(p_id uuid,p_expected uuid,p_revision uuid,p_category text,p_amount bigint,p_note text,p_start date,p_active boolean) returns void
language plpgsql security definer set search_path='' as $$
declare t public.recurring_expenses%rowtype;
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421935);
 if p_id is null or p_revision is null or p_revision=p_expected or p_category is null or p_category not in ('electricity','water','fuel','transport','repair','other') or p_amount is null or p_amount not between 1 and 10000000000 or p_note is null or length(trim(p_note)) not between 1 and 300 or p_start is null or p_start<date '2000-01-01' or p_start>date '2100-12-31' or p_active is null then raise exception 'Lịch chi phí không hợp lệ';end if;
 select * into t from public.recurring_expenses where id=p_id;
 if t.revision=p_revision and (t.category,t.amount,t.note,t.active,t.next_due) is not distinct from (p_category,p_amount,trim(p_note),p_active,p_start) then return;end if;
 if t.revision is distinct from p_expected then raise exception 'Lịch chi phí đã thay đổi. Tải lại.';end if;
 if t.id is null then
  insert into public.recurring_expenses(id,category,amount,note,anchor_day,next_due,active,revision,created_by) values(p_id,p_category,p_amount,trim(p_note),extract(day from p_start)::int,p_start,p_active,p_revision,auth.uid());
 else
  if t.next_due<>p_start then raise exception 'Ngày kỳ đang chờ không được ghi đè; xử lý hoặc bỏ qua kỳ này trước';end if;
  update public.recurring_expenses set category=p_category,amount=p_amount,note=trim(p_note),active=p_active,revision=p_revision,updated_at=now() where id=p_id;
 end if;
end $$;
create function public.v4_recurring_resolve(p_id uuid,p_expected uuid,p_due date,p_revision uuid,p_paid_on date,p_amount bigint,p_note text,p_skip boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare t public.recurring_expenses%rowtype; o public.recurring_expense_occurrences%rowtype; eid uuid; d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 perform public._require_owner();perform pg_advisory_xact_lock(78421935);
 if p_id is null or p_expected is null or p_due is null or p_revision is null or p_revision=p_expected or p_skip is null or p_note is null or length(trim(p_note))>300 then raise exception 'Thông tin kỳ không hợp lệ';end if;
 if not p_skip and (p_paid_on is null or p_paid_on>d or p_amount is null or p_amount not between 1 and 10000000000) then raise exception 'Ngày chi hoặc số tiền không hợp lệ';end if;
 select * into o from public.recurring_expense_occurrences where template_id=p_id and due_on=p_due;
 if found then
  if (p_skip and o.expense_id is null and o.note=trim(p_note)) or (not p_skip and o.expense_id is not null and (o.paid_on,o.amount,o.note) is not distinct from (p_paid_on,p_amount,trim(p_note))) then return o.expense_id;end if;
  raise exception 'Kỳ này đã được xử lý. Không ghi lại';
 end if;
 select * into t from public.recurring_expenses where id=p_id;
 if not found or not t.active or t.revision is distinct from p_expected or t.next_due<>p_due or p_due>d then raise exception 'Kỳ chưa đến hạn hoặc lịch đã thay đổi. Tải lại.';end if;
 if not p_skip then
  insert into public.expenses(expense_date,category,amount,note,created_by) values(p_paid_on,t.category,p_amount,trim(p_note),auth.uid()) returning id into eid;
 end if;
 insert into public.recurring_expense_occurrences(template_id,due_on,expense_id,amount,paid_on,note,created_by) values(p_id,p_due,eid,case when p_skip then null else p_amount end,case when p_skip then null else p_paid_on end,trim(p_note),auth.uid());
 update public.recurring_expenses set next_due=public.v4_month_day((p_due+interval '1 month')::date,anchor_day),revision=p_revision,updated_at=now() where id=p_id;
 return eid;
end $$;
revoke all on function public.v4_payroll_reminder_get(),public.v4_payroll_reminder_set(integer,uuid,uuid),public.v4_recurring_list(),public.v4_recurring_save(uuid,uuid,uuid,text,bigint,text,date,boolean),public.v4_recurring_resolve(uuid,uuid,date,uuid,date,bigint,text,boolean) from public,anon,service_role;
grant execute on function public.v4_payroll_reminder_get(),public.v4_payroll_reminder_set(integer,uuid,uuid),public.v4_recurring_list(),public.v4_recurring_save(uuid,uuid,uuid,text,bigint,text,date,boolean),public.v4_recurring_resolve(uuid,uuid,date,uuid,date,bigint,text,boolean) to authenticated;
notify pgrst,'reload schema';

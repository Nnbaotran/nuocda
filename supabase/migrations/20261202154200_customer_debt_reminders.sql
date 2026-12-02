-- Additive migration; keeps existing create_customer RPC intact for older clients.
begin;
alter table public.customers
  add column reminder_days smallint[] not null default '{}'::smallint[],
  add constraint customers_reminder_days_valid check (
    cardinality(reminder_days) <= 31
    and array_position(reminder_days, null::smallint) is null
    and reminder_days <@ array[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31]::smallint[]
  );
grant update (reminder_days) on public.customers to authenticated;

create function public.create_customer_with_reminders(
  p_name text, p_phone text, p_address text, p_note text, p_prices jsonb,
  p_opening_debt bigint, p_opening_date date, p_reminder_days smallint[]
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare v_id uuid;
begin
  v_id := public.create_customer(p_name,p_phone,p_address,p_note,p_prices,p_opening_debt,p_opening_date);
  update public.customers set reminder_days = coalesce(p_reminder_days,'{}'::smallint[]) where id = v_id;
  if not found then raise exception 'Không lưu được lịch nhắc'; end if;
  return v_id;
end;
$$;
revoke all on function public.create_customer_with_reminders(text,text,text,text,jsonb,bigint,date,smallint[]) from public, anon;
grant execute on function public.create_customer_with_reminders(text,text,text,text,jsonb,bigint,date,smallint[]) to authenticated;

create function public.due_debt_reminders()
returns table(customer_id uuid, name text, balance bigint)
language sql stable security invoker set search_path = ''
as $$
  with d as (select (now() at time zone 'Asia/Ho_Chi_Minh')::date as today),
  m as (select extract(day from today)::int as day, extract(day from (date_trunc('month',today::timestamp) + interval '1 month - 1 day'))::int as last_day from d)
  select c.id, c.name, b.balance::bigint
  from public.customers c join public.customer_balances b on b.customer_id = c.id
  cross join m
  where c.is_active and b.balance > 0
    and exists (select 1 from unnest(c.reminder_days) as n(day) where least(n.day,m.last_day) = m.day)
  order by b.balance desc, c.name;
$$;
revoke all on function public.due_debt_reminders() from public, anon;
grant execute on function public.due_debt_reminders() to authenticated;
commit;

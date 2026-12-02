-- Only run after restoring the old frontend; removing reminder_days loses configured dates.
begin;
drop function public.due_debt_reminders();
drop function public.create_customer_with_reminders(text,text,text,text,jsonb,bigint,date,smallint[]);
alter table public.customers drop column reminder_days;
commit;

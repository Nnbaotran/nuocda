-- Continuous employee payroll periods and lock through last valid settlement.
create or replace function public.payroll_period_preview(p_month date)
returns table(employee_id uuid,employee_name text,"position" text,salary_type text,salary_amount bigint,
 days_in_month integer,work_units numeric,base_pay bigint,bonus bigint,penalty bigint,
 advance_amount bigint,carry_in bigint,net_pay bigint,period_start date,period_end date,can_close boolean)
language plpgsql stable security invoker set search_path='' as $$
declare m0 date:=date_trunc('month',p_month)::date;
 m1 date:=(m0+interval '1 month')::date;
 cutoff date:=least(m1-1,(now() at time zone 'Asia/Ho_Chi_Minh')::date);
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ mới được thao tác' using errcode='42501'; end if;
 if p_month is null or m0>cutoff then raise exception 'Tháng không hợp lệ';end if;
 return query
 with periods as (
  select e.*,coalesce(prev.period_end+1,first_activity.first_day) as starts,coalesce(prev.carry_out,0)::bigint as carried,
    prev.period_end as last_end
  from public.employees e
  left join lateral(select p.period_end,p.carry_out from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id
    where p.employee_id=e.id and b.voided_at is null order by p.period_end desc limit 1) prev on true
  left join lateral(select least(
    (select min(t.work_date) from public.attendance t where t.employee_id=e.id and t.units>0),
    (select min(t.adj_date) from public.salary_adjustments t where t.employee_id=e.id),
    (select min(t.effective_date) from public.salary_advances t where t.employee_id=e.id)
  ) as first_day) first_activity on prev.period_end is null
 ), amounts as (
  select e.*,
   coalesce(w.units,0)::numeric as units,coalesce(w.base,0)::bigint as base,
   coalesce(a.bonus,0)::bigint as bonuses,coalesce(a.penalty,0)::bigint as penalties,
   coalesce(v.amount,0)::bigint as advances
  from periods e
  left join lateral(
   select sum(q.units) units,sum(case when e.salary_type='monthly' then round(e.salary_amount::numeric*q.units/q.ndays)
            else round(e.salary_amount::numeric*q.units) end) base
   from (select sum(t.units) units, ((date_trunc('month',t.work_date)+interval '1 month')::date-date_trunc('month',t.work_date)::date) ndays
      from public.attendance t where t.employee_id=e.id and t.work_date between e.starts and cutoff
      group by date_trunc('month',t.work_date)) q
  ) w on true
  left join lateral(select sum(t.amount) filter(where t.kind='bonus') bonus,sum(t.amount) filter(where t.kind='penalty') penalty
   from public.salary_adjustments t where t.employee_id=e.id and t.adj_date between e.starts and cutoff) a on true
  left join lateral(select sum(t.amount) amount from public.salary_advances t
   where t.employee_id=e.id and t.effective_date between e.starts and cutoff) v on true
 )
 select x.id,x.name,x.position,x.salary_type,x.salary_amount,m1-m0,x.units,x.base,x.bonuses,x.penalties,x.advances,
   case when x.starts<=cutoff or x.last_end=cutoff then x.carried else 0 end,
   case when x.starts<=cutoff then x.base+x.bonuses-x.penalties-x.advances+x.carried when x.last_end=cutoff then x.carried else 0 end,
   x.starts,cutoff,coalesce(x.starts<=cutoff,false)
 from amounts x where x.is_active or x.units<>0 or x.bonuses<>0 or x.penalties<>0 or x.advances<>0 or x.carried<>0
 order by x.name,x.id;
end $$;

create or replace function public._salary_period_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare d0 date; d1 date; e0 uuid; e1 uuid;
begin
 if tg_op in ('UPDATE','DELETE') then
   e0:=old.employee_id;
   if tg_table_name='attendance' then d0:=old.work_date; else d0:=old.adj_date; end if;
 end if;
 if tg_op in ('INSERT','UPDATE') then
   e1:=new.employee_id;
   if tg_table_name='attendance' then d1:=new.work_date; else d1:=new.adj_date; end if;
 end if;
 if exists(select 1 from public.salary_payouts p join public.salary_batches b on b.id=p.batch_id
  where b.voided_at is null and ((p.employee_id=e0 and d0 <= p.period_end)
  or (p.employee_id=e1 and d1 <= p.period_end))) then
  raise exception 'Ngày công/thưởng phạt đã khóa đến ngày chốt lương gần nhất.';
 end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;

begin;

create table if not exists public.product_events (
  id uuid primary key,
  visitor_id uuid not null,
  session_id uuid not null,
  name text not null check (name in ('app_opened','import_started','import_saved','reading_active','annotation_saved','collection_saved')),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  is_test boolean not null,
  import_id uuid,
  method text,
  check ((name in ('import_started','import_saved') and import_id is not null and method is not null and method in ('paste','manual','extension'))
      or (name not in ('import_started','import_saved') and import_id is null and method is null)),
  unique (visitor_id, session_id, name, import_id)
);
create index if not exists product_events_received on public.product_events(received_at);
create index if not exists product_events_visitor_time on public.product_events(visitor_id, received_at);
alter table public.product_events enable row level security;
revoke all on public.product_events from public, anon, authenticated, service_role;
grant select on public.product_events to service_role;

-- Only the server's Secret/service_role key can call this RPC. Never grant it to anon.
create or replace function public.record_product_event(p_event jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  visitor uuid := (p_event->>'visitor_id')::uuid;
  session uuid := (p_event->>'session_id')::uuid;
  event_name text := p_event->>'name';
  attempt uuid := (p_event->>'import_id')::uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(visitor::text, 0));
  if exists (select 1 from public.product_events e where e.id = (p_event->>'id')::uuid
    or (attempt is not null and e.visitor_id=visitor and e.session_id=session and e.name=event_name and e.import_id=attempt)) then
    return 'duplicate';
  end if;
  if (select count(*) from public.product_events e where e.visitor_id=visitor and e.received_at > clock_timestamp() - interval '1 minute') >= 60 then
    return 'limited';
  end if;
  insert into public.product_events (id,visitor_id,session_id,name,occurred_at,is_test,import_id,method)
  values ((p_event->>'id')::uuid,visitor,session,event_name,(p_event->>'occurred_at')::timestamptz,(p_event->>'is_test')::boolean,attempt,p_event->>'method')
  on conflict do nothing;
  return 'inserted';
end;
$$;
revoke all on function public.record_product_event(jsonb) from public, anon, authenticated;
grant execute on function public.record_product_event(jsonb) to service_role;

-- Admin-only views. No anonymous/authenticated browser role can query these.
create or replace view public.product_analytics_daily with (security_invoker=true) as
select (received_at at time zone 'Asia/Shanghai')::date as day,
  count(distinct visitor_id) filter (where name='app_opened') as opened_visitors,
  count(distinct visitor_id) filter (where name in ('import_saved','reading_active','annotation_saved','collection_saved')) as active_visitors,
  count(distinct visitor_id) filter (where name='reading_active') as reading_visitors,
  count(distinct visitor_id) filter (where name='annotation_saved') as annotation_visitors,
  count(distinct visitor_id) filter (where name='collection_saved') as collection_visitors,
  count(*) filter (where name='import_started') as import_starts,
  count(*) filter (where name='import_saved') as import_saves
from public.product_events where not is_test group by 1;

-- Conversion is attributed to the start day/method, including saves across midnight within 24 hours.
create or replace view public.product_analytics_import_funnel with (security_invoker=true) as
select (s.received_at at time zone 'Asia/Shanghai')::date as day, s.method,
  count(*) as starts, count(c.id) as completed_within_24h,
  round(count(c.id)::numeric / nullif(count(*),0),4) as completion_rate,
  max(s.received_at) + interval '24 hours' < now() as cohort_settled
from public.product_events s left join public.product_events c on
  c.visitor_id=s.visitor_id and c.session_id=s.session_id and c.import_id=s.import_id and c.name='import_saved'
  and not c.is_test and c.received_at between s.received_at and s.received_at + interval '24 hours'
where s.name='import_started' and not s.is_test group by 1,2;

create or replace view public.product_analytics_retention with (security_invoker=true) as
with activity as (
  select distinct visitor_id,(received_at at time zone 'Asia/Shanghai')::date as day from public.product_events
  where not is_test and name in ('import_saved','reading_active','annotation_saved','collection_saved')
), cohorts as (select visitor_id,min(day) as first_day from activity group by visitor_id)
select c.first_day,count(*) as cohort_size,
  case when c.first_day + 1 < (now() at time zone 'Asia/Shanghai')::date then
    round(count(*) filter (where exists(select 1 from activity a where a.visitor_id=c.visitor_id and a.day=c.first_day+1))::numeric/count(*),4) end as day1_retention,
  case when c.first_day + 7 < (now() at time zone 'Asia/Shanghai')::date then
    round(count(*) filter (where exists(select 1 from activity a where a.visitor_id=c.visitor_id and a.day=c.first_day+7))::numeric/count(*),4) end as day7_retention
from cohorts c group by c.first_day;

revoke all on public.product_analytics_daily, public.product_analytics_import_funnel, public.product_analytics_retention from public, anon, authenticated;
grant select on public.product_analytics_daily, public.product_analytics_import_funnel, public.product_analytics_retention to service_role;
commit;

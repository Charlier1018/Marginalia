begin;

create table if not exists public.ai_request_quota (
  user_id uuid primary key references auth.users(id) on delete cascade,
  usage_day date not null,
  daily_count integer not null default 0,
  recent_requests timestamptz[] not null default '{}'
);
alter table public.ai_request_quota enable row level security;
revoke all on public.ai_request_quota from public, anon, authenticated;

-- Only this transaction may change counters. Clients can consume their own quota,
-- but cannot specify another user, set counts or reset the clock.
create or replace function public.consume_ai_quota()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  current_time_at_lock timestamptz;
  today date;
  quota public.ai_request_quota%rowtype;
  recent timestamptz[];
  retry integer;
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  insert into public.ai_request_quota(user_id, usage_day)
    values(caller, (clock_timestamp() at time zone 'Asia/Shanghai')::date)
    on conflict(user_id) do nothing;
  select * into quota from public.ai_request_quota where user_id = caller for update;
  current_time_at_lock := clock_timestamp();
  today := (current_time_at_lock at time zone 'Asia/Shanghai')::date;
  select coalesce(array_agg(t order by t), '{}'::timestamptz[]) into recent
    from unnest(quota.recent_requests) as t where t > current_time_at_lock - interval '60 seconds';
  if quota.usage_day <> today then quota.daily_count := 0; end if;
  if quota.daily_count >= 50 then
    retry := greatest(1, ceil(extract(epoch from ((today + 1)::timestamp at time zone 'Asia/Shanghai') - current_time_at_lock))::integer);
    return jsonb_build_object('allowed', false, 'limit', 'day', 'retry_after', retry);
  end if;
  if cardinality(recent) >= 5 then
    retry := greatest(1, ceil(extract(epoch from recent[1] + interval '60 seconds' - current_time_at_lock))::integer);
    return jsonb_build_object('allowed', false, 'limit', 'minute', 'retry_after', retry);
  end if;
  update public.ai_request_quota set usage_day = today,
    daily_count = quota.daily_count + 1,
    recent_requests = array_append(recent, current_time_at_lock)
    where user_id = caller;
  return jsonb_build_object('allowed', true, 'retry_after', 0);
end;
$$;
revoke all on function public.consume_ai_quota() from public, anon, authenticated;
grant execute on function public.consume_ai_quota() to authenticated;

commit;

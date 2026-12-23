begin;
create table if not exists public.feedback_quota (
  user_id uuid primary key references auth.users(id) on delete cascade,
  usage_day date not null,
  daily_count integer not null,
  last_request timestamptz not null
);
alter table public.feedback_quota enable row level security;
revoke all on public.feedback_quota from public, anon, authenticated;
create or replace function public.consume_feedback_quota()
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  moment timestamptz := clock_timestamp();
  today date := (moment at time zone 'Asia/Shanghai')::date;
  quota public.feedback_quota%rowtype;
begin
  if caller is null then return false; end if;
  insert into public.feedback_quota values (caller, today, 0, '-infinity') on conflict do nothing;
  select * into quota from public.feedback_quota where user_id = caller for update;
  if quota.last_request > moment - interval '1 minute' or (quota.usage_day = today and quota.daily_count >= 5) then return false; end if;
  update public.feedback_quota set usage_day = today, daily_count = case when quota.usage_day = today then quota.daily_count + 1 else 1 end, last_request = moment where user_id = caller;
  return true;
end;
$$;
revoke all on function public.consume_feedback_quota() from public, anon;
grant execute on function public.consume_feedback_quota() to authenticated;
commit;

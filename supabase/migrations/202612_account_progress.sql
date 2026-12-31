create table if not exists public.learning_saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null check (revision > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object')
);
alter table public.learning_saves enable row level security;
revoke all on public.learning_saves from public, anon, authenticated;
grant select, insert, update on public.learning_saves to authenticated;
create policy learning_saves_owner on public.learning_saves for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

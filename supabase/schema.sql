create table public.p06_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data->'companies') is not distinct from 'array'),
  updated_at timestamptz not null default now()
);

alter table public.p06_state enable row level security;
revoke all on public.p06_state from public, anon, authenticated;
grant select, insert, update on public.p06_state to authenticated;
create policy p06_workspace_owner on public.p06_state for all to authenticated
  using (user_id = (select auth.uid()) and not coalesce((select auth.jwt()->>'is_anonymous')::boolean, false))
  with check (user_id = (select auth.uid()) and not coalesce((select auth.jwt()->>'is_anonymous')::boolean, false));

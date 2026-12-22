-- CIU CRM mobile push-token registry.
-- Additive only: does not modify or delete existing CRM records.
-- Review and apply through the normal migration process; this file has not been executed.

create table if not exists public.mobile_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  expo_push_token text not null,
  platform text not null check (platform in ('ios', 'android')),
  device_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, expo_push_token)
);

alter table public.mobile_push_tokens enable row level security;

drop policy if exists "Users can read own mobile push tokens" on public.mobile_push_tokens;
create policy "Users can read own mobile push tokens"
  on public.mobile_push_tokens for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can register own mobile push tokens" on public.mobile_push_tokens;
create policy "Users can register own mobile push tokens"
  on public.mobile_push_tokens for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own mobile push tokens" on public.mobile_push_tokens;
create policy "Users can update own mobile push tokens"
  on public.mobile_push_tokens for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own mobile push tokens" on public.mobile_push_tokens;
create policy "Users can delete own mobile push tokens"
  on public.mobile_push_tokens for delete
  to authenticated
  using (auth.uid() = user_id);

create index if not exists mobile_push_tokens_user_id_idx
  on public.mobile_push_tokens(user_id);
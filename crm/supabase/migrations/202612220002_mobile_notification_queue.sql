-- Enable the Supabase-supported scheduler and outbound HTTP extension for push dispatch.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- CIU CRM mobile notification queue and assignment triggers.
-- Additive only. This migration has not been applied to the live database.

create table if not exists public.mobile_notification_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('task_assigned', 'lead_assigned')),
  title text not null,
  body text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'sent', 'failed')),
  attempts integer not null default 0,
  last_error text,
  available_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists mobile_notification_queue_pending_idx
  on public.mobile_notification_queue(status, available_at, created_at);

alter table public.mobile_notification_queue enable row level security;
-- No authenticated-user policies: only trusted service-role processing can access this queue.

create or replace function public.enqueue_mobile_assignment_notification()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if tg_table_name = 'tasks' then
    if new.assigned_to is not null
      and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to) then
      insert into public.mobile_notification_queue
        (user_id, event_type, title, body, payload)
      values (
        new.assigned_to,
        'task_assigned',
        'New CRM task assigned',
        'A task has been assigned to you in CIU CRM.',
        jsonb_build_object('screen', 'Tasks', 'task_id', new.id)
      );
    end if;
  elsif tg_table_name = 'leads' then
    if new.assigned_to is not null
      and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to) then
      insert into public.mobile_notification_queue
        (user_id, event_type, title, body, payload)
      values (
        new.assigned_to,
        'lead_assigned',
        'New CRM lead assigned',
        'A lead has been assigned to you in CIU CRM.',
        jsonb_build_object('screen', 'Leads', 'lead_id', new.id)
      );
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists mobile_notify_task_assignment on public.tasks;
create trigger mobile_notify_task_assignment
  after insert or update of assigned_to on public.tasks
  for each row execute function public.enqueue_mobile_assignment_notification();

drop trigger if exists mobile_notify_lead_assignment on public.leads;
create trigger mobile_notify_lead_assignment
  after insert or update of assigned_to on public.leads
  for each row execute function public.enqueue_mobile_assignment_notification();

create or replace function public.claim_mobile_notification_batch(p_limit integer default 100)
returns setof public.mobile_notification_queue
language sql
security definer
set search_path = public, pg_catalog
as $$
  with claimed as (
    select id
    from public.mobile_notification_queue
    where status = 'queued'
      and available_at <= now()
    order by created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 100), 100))
  )
  update public.mobile_notification_queue as q
  set status = 'processing',
      attempts = q.attempts + 1,
      last_error = null
  from claimed
  where q.id = claimed.id
  returning q.*;
$$;

revoke all on function public.claim_mobile_notification_batch(integer) from public, anon, authenticated;
grant execute on function public.claim_mobile_notification_batch(integer) to service_role;


-- Verify the scheduled sender using a random secret held only in Supabase Vault.
create or replace function public.verify_mobile_push_cron_secret(p_secret text)
returns boolean
language sql
security definer
set search_path = public, vault, pg_catalog
as $$
  select p_secret is not null and exists (
    select 1
    from vault.decrypted_secrets
    where name = 'ciu_crm_mobile_push_cron_secret'
      and decrypted_secret = p_secret
  );
$$;

revoke all on function public.verify_mobile_push_cron_secret(text) from public, anon, authenticated;
grant execute on function public.verify_mobile_push_cron_secret(text) to service_role;

-- Create a strong secret once; the value itself is never written to source control.
select vault.create_secret(
  replace(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  'ciu_crm_mobile_push_cron_secret',
  'Private bearer secret used by the CIU CRM mobile push dispatcher'
)
where not exists (
  select 1 from vault.secrets where name = 'ciu_crm_mobile_push_cron_secret'
);

-- Poll the queue once per minute. The secret is read from Vault at execution time.
select cron.schedule(
  'ciu-crm-mobile-push-dispatch',
  '* * * * *',
  $cron$
    select net.http_post(
      url := 'https://bcneaztsabazualwxaoi.supabase.co/functions/v1/send-mobile-notifications',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'ciu_crm_mobile_push_cron_secret'
          limit 1
        )
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    );
  $cron$
);

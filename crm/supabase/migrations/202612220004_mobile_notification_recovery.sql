-- Recover notification batches that were claimed before a function timeout or worker restart.
create or replace function public.claim_mobile_notification_batch(p_limit integer default 100)
returns setof public.mobile_notification_queue
language sql
security definer
set search_path = public, pg_catalog
as $$
  with claimed as (
    select id
    from public.mobile_notification_queue
    where (
      status = 'queued'
      and available_at <= now()
    ) or (
      status = 'processing'
      and created_at < now() - interval '5 minutes'
    )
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

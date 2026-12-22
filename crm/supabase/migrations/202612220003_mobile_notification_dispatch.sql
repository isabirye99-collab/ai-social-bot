-- Dispatch mobile notifications immediately after queue insertion.
-- pg_net was tested against the deployed Edge Function and returned HTTP 200.

create or replace function public.dispatch_mobile_notification_queue()
returns trigger
language plpgsql
security definer
set search_path = public, vault, net, pg_catalog
as $$
declare
  v_secret text;
begin
  select decrypted_secret
    into v_secret
  from vault.decrypted_secrets
  where name = 'ciu_crm_mobile_push_cron_secret'
  limit 1;

  if v_secret is null then
    raise warning 'CIU CRM mobile push secret is unavailable in Vault; notification remains queued';
    return new;
  end if;

  perform net.http_post(
    url := 'https://bcneaztsabazualwxaoi.supabase.co/functions/v1/send-mobile-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );

  return new;
end;
$$;

revoke all on function public.dispatch_mobile_notification_queue() from public, anon, authenticated;

drop trigger if exists mobile_dispatch_notification_queue on public.mobile_notification_queue;
create trigger mobile_dispatch_notification_queue
  after insert on public.mobile_notification_queue
  for each row execute function public.dispatch_mobile_notification_queue();

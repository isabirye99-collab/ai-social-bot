-- Expose only the public branding fields needed on the unauthenticated login page.
-- Do not grant anonymous access to the full crm_settings row.
create or replace function public.get_public_crm_branding()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'logo_data_url', s.logo_data_url,
    'preferences', jsonb_build_object(
      'crmName', s.preferences ->> 'crmName',
      'primaryColor', s.preferences ->> 'primaryColor',
      'bannerImageDataUrl', s.preferences ->> 'bannerImageDataUrl'
    )
  )
  from public.crm_settings as s
  where s.id = 1
  limit 1;
$$;

revoke all on function public.get_public_crm_branding() from public;
grant execute on function public.get_public_crm_branding() to anon, authenticated;

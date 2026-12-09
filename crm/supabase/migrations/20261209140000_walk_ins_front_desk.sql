-- Walk-in register and public QR inquiry flow. Additive only.
create table if not exists public.walk_in_visits (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete set null,
  visitor_name text not null,
  phone text not null,
  email text,
  programme text,
  intake_year smallint,
  intake_month smallint check (intake_month is null or intake_month in (2,4,8,11)),
  inquiry_notes text,
  entry_method text not null check (entry_method in ('front_desk','qr_code')),
  visit_at timestamptz not null default now(),
  attended_by uuid references public.profiles(id) on delete set null,
  follow_up_task_id uuid references public.tasks(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists walk_in_visits_visit_at_idx on public.walk_in_visits(visit_at desc);
create index if not exists walk_in_visits_lead_idx on public.walk_in_visits(lead_id);
create index if not exists walk_in_visits_intake_idx on public.walk_in_visits(intake_year,intake_month);
alter table public.walk_in_visits enable row level security;
drop policy if exists walk_in_visits_read_authorised on public.walk_in_visits;
create policy walk_in_visits_read_authorised on public.walk_in_visits for select to authenticated using (
 exists (select 1 from public.profiles p where p.id=auth.uid() and p.role::text in ('super_admin','admin','manager','marketing','salesperson'))
);
drop policy if exists walk_in_visits_insert_authorised on public.walk_in_visits;
create policy walk_in_visits_insert_authorised on public.walk_in_visits for insert to authenticated with check (
 exists (select 1 from public.profiles p where p.id=auth.uid() and p.role::text in ('super_admin','admin','manager','marketing','salesperson'))
);
grant select,insert on public.walk_in_visits to authenticated;
revoke all on public.walk_in_visits from anon;

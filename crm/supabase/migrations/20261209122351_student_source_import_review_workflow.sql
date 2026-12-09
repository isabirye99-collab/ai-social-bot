-- Student Sources & Referrals: staging import and intake-aware review
create table if not exists public.student_source_import_batches (
  id uuid primary key default gen_random_uuid(),
  original_file_name text not null,
  uploaded_by uuid references auth.users(id) on delete set null,
  status text not null default 'review' check (status in ('review','approved','exported','archived')),
  total_rows integer not null default 0 check (total_rows >= 0),
  intake_summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.student_source_import_rows (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.student_source_import_batches(id) on delete cascade,
  sheet_name text not null,
  source_row_number integer not null,
  intake_year integer,
  intake_month integer,
  intake_label text not null default 'Unassigned',
  raw_data jsonb not null default '{}'::jsonb,
  row_issues text[] not null default '{}',
  duplicate_key text,
  created_at timestamptz not null default now(),
  unique (batch_id, sheet_name, source_row_number)
);
create index if not exists student_source_import_batches_created_idx on public.student_source_import_batches(created_at desc);
create index if not exists student_source_import_rows_batch_intake_idx on public.student_source_import_rows(batch_id, intake_year, intake_month);
create index if not exists student_source_import_rows_duplicate_idx on public.student_source_import_rows(batch_id, duplicate_key) where duplicate_key is not null;
alter table public.student_source_import_batches enable row level security;
alter table public.student_source_import_rows enable row level security;
drop policy if exists student_source_import_batches_authorised on public.student_source_import_batches;
create policy student_source_import_batches_authorised on public.student_source_import_batches for all to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role::text = any(array['super_admin','admin','manager','marketing','finance'])))
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role::text = any(array['super_admin','admin','manager','marketing','finance'])));
drop policy if exists student_source_import_rows_authorised on public.student_source_import_rows;
create policy student_source_import_rows_authorised on public.student_source_import_rows for all to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role::text = any(array['super_admin','admin','manager','marketing','finance'])))
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role::text = any(array['super_admin','admin','manager','marketing','finance'])));
grant select, insert, update, delete on public.student_source_import_batches to authenticated;
grant select, insert, update, delete on public.student_source_import_rows to authenticated;

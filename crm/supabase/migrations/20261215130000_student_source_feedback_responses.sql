create table if not exists public.student_source_feedback_responses (
  id uuid primary key default gen_random_uuid(),
  form_name text not null default 'CIU Feedback Form August 2026',
  response_timestamp timestamptz,
  email text,
  full_name text,
  gender text,
  phone text,
  secondary_school text,
  programme text,
  advertising_channels jsonb not null default '{}'::jsonb,
  most_influential_source text,
  referrer_name text,
  recommendation_score smallint check (recommendation_score is null or recommendation_score between 1 and 10),
  recommendation_reason text,
  intake_year smallint,
  intake_month smallint check (intake_month is null or intake_month in (2,4,8,11)),
  matched_admission_id uuid references public.admissions(id) on delete set null,
  match_status text not null default 'unmatched' check (match_status in ('matched','review_required','unmatched')),
  raw_data jsonb not null default '{}'::jsonb,
  response_fingerprint text not null unique,
  imported_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists student_source_feedback_intake_idx
  on public.student_source_feedback_responses (intake_year, intake_month);
create index if not exists student_source_feedback_email_idx
  on public.student_source_feedback_responses (lower(email));
create index if not exists student_source_feedback_phone_idx
  on public.student_source_feedback_responses (phone);

alter table public.student_source_feedback_responses enable row level security;

drop policy if exists student_source_feedback_authorised on public.student_source_feedback_responses;
create policy student_source_feedback_authorised
  on public.student_source_feedback_responses
  for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role::text in ('super_admin','admin','manager','marketing','finance')
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role::text in ('super_admin','admin','manager','marketing','finance')
    )
  );

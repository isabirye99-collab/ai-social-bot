-- Student source survey, referral verification, and commission control.
-- Additive only: existing CRM/student/referral records are not changed or removed.

create table if not exists public.student_source_responses (
  id uuid primary key default gen_random_uuid(),
  admission_id uuid references public.admissions(id) on delete set null,
  ciu_number text,
  student_name text not null,
  student_phone text,
  student_email text,
  programme text,
  intake_year smallint,
  intake_month smallint check (intake_month is null or intake_month in (2,4,8,11)),
  first_source text not null,
  influential_factor text,
  referrer_category text check (referrer_category is null or referrer_category in ('Alumni','Individuals','Other referral partners','Staff','Current students','Education agents','Schools or organisations')),
  referrer_name text,
  referrer_contact text,
  other_source text,
  privacy_consent boolean not null default false,
  match_status text not null default 'review_required' check (match_status in ('matched','review_required','unmatched')),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','disputed')),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists student_source_responses_admission_idx on public.student_source_responses(admission_id);
create index if not exists student_source_responses_intake_idx on public.student_source_responses(intake_year, intake_month);
create index if not exists student_source_responses_source_idx on public.student_source_responses(first_source);
create index if not exists student_source_responses_verification_idx on public.student_source_responses(verification_status, submitted_at desc);

create table if not exists public.referral_commissions (
  id uuid primary key default gen_random_uuid(),
  source_response_id uuid not null unique references public.student_source_responses(id) on delete restrict,
  admission_id uuid references public.admissions(id) on delete set null,
  referrer_category text not null check (referrer_category in ('Alumni','Individuals','Other referral partners','Staff','Current students','Education agents','Schools or organisations')),
  referrer_name text not null,
  referrer_contact text,
  programme text,
  intake_year smallint,
  intake_month smallint check (intake_month is null or intake_month in (2,4,8,11)),
  first_semester_tuition_fee numeric(14,2) not null default 0 check (first_semester_tuition_fee >= 0),
  commission_rate numeric(5,2) not null default 5.00 check (commission_rate = 5.00),
  commission_amount numeric(14,2) not null default 0 check (commission_amount >= 0),
  status text not null default 'pending_verification' check (status in ('pending_verification','verified','pending_approval','approved','payable','paid','rejected','disputed')),
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  paid_by uuid references public.profiles(id) on delete set null,
  paid_at timestamptz,
  payment_reference text,
  decision_notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists referral_commissions_status_idx on public.referral_commissions(status, created_at desc);
create index if not exists referral_commissions_admission_idx on public.referral_commissions(admission_id);
create index if not exists referral_commissions_intake_idx on public.referral_commissions(intake_year, intake_month);

alter table public.student_source_responses enable row level security;
alter table public.referral_commissions enable row level security;

drop policy if exists student_source_responses_read_authorised on public.student_source_responses;
create policy student_source_responses_read_authorised on public.student_source_responses
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role::text in ('super_admin','admin','manager','marketing','finance'))
);

drop policy if exists student_source_responses_review_authorised on public.student_source_responses;
create policy student_source_responses_review_authorised on public.student_source_responses
for update to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role::text in ('super_admin','admin','manager','marketing','finance'))
) with check (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role::text in ('super_admin','admin','manager','marketing','finance'))
);

drop policy if exists referral_commissions_read_authorised on public.referral_commissions;
create policy referral_commissions_read_authorised on public.referral_commissions
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role::text in ('super_admin','admin','manager','finance','marketing'))
);

drop policy if exists referral_commissions_manage_authorised on public.referral_commissions;
create policy referral_commissions_manage_authorised on public.referral_commissions
for all to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role::text in ('super_admin','admin','manager','finance'))
) with check (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role::text in ('super_admin','admin','manager','finance'))
);

create or replace function public.set_student_source_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists student_source_responses_updated_at on public.student_source_responses;
create trigger student_source_responses_updated_at before update on public.student_source_responses
for each row execute function public.set_student_source_updated_at();

drop trigger if exists referral_commissions_updated_at on public.referral_commissions;
create trigger referral_commissions_updated_at before update on public.referral_commissions
for each row execute function public.set_student_source_updated_at();

-- The public form can only write through the server-side Edge Function.
revoke insert, update, delete on public.student_source_responses from anon, authenticated;
grant select, update on public.student_source_responses to authenticated;
revoke insert, update, delete on public.referral_commissions from anon, authenticated;
grant select, insert, update on public.referral_commissions to authenticated;

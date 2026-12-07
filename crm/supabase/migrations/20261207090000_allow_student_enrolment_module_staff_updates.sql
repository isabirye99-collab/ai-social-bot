create or replace function private.has_student_enrolment_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.is_active is true
      and (
        p.role::text = 'super_admin'
        or coalesce('pipeline' = any(p.module_permissions), false)
        or (
          p.module_permissions is null
          and p.role::text in ('admin', 'manager', 'salesperson', 'finance', 'viewer')
        )
      )
  );
$function$;

revoke all on function private.has_student_enrolment_access() from public;
grant execute on function private.has_student_enrolment_access() to authenticated;

drop policy if exists leads_student_enrolment_staff_read on public.leads;
create policy leads_student_enrolment_staff_read
on public.leads
for select
to authenticated
using (
  private.has_student_enrolment_access()
  and private.is_student_enrolment_lead(id)
);

drop policy if exists leads_student_enrolment_staff_update on public.leads;
create policy leads_student_enrolment_staff_update
on public.leads
for update
to authenticated
using (
  private.has_student_enrolment_access()
  and private.is_student_enrolment_lead(id)
)
with check (
  private.has_student_enrolment_access()
  and private.is_student_enrolment_update_result(id)
);

drop policy if exists admissions_student_enrolment_staff_read on public.admissions;
create policy admissions_student_enrolment_staff_read
on public.admissions
for select
to authenticated
using (
  private.has_student_enrolment_access()
  and private.is_student_enrolment_lead(lead_id)
);

drop policy if exists admissions_student_enrolment_staff_update on public.admissions;
create policy admissions_student_enrolment_staff_update
on public.admissions
for update
to authenticated
using (
  private.has_student_enrolment_access()
  and private.is_student_enrolment_lead(lead_id)
)
with check (
  private.has_student_enrolment_access()
  and private.is_student_enrolment_lead(lead_id)
);

create or replace function private.is_salesperson()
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
      and p.role::text = 'salesperson'
      and p.is_active is true
  );
$function$;

create or replace function private.is_student_enrolment_lead(p_lead_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.leads l
    where l.id = p_lead_id
      and (
        lower(coalesce(l.status::text, '')) in ('qualified', 'converted')
        or lower(regexp_replace(coalesce(l.follow_up_status::text, ''), '[_-]+', ' ', 'g')) in (
          'admitted', 'admission', 'admission confirmed', 'admitted student',
          'applied/admitted', 'accepted', 'offer made', 'acceptance paid',
          'acceptance fee paid', 'paid acceptance fee', 'application fee paid',
          'paid application fee', 'applied', 'enrolled', 'registered',
          'registration complete', 'student registered', 'interested',
          'follow up later', 'financial issues', 'still deciding', 'no answer',
          'unreachable', 'deferred', 'not interested', 'lost / withdrawn',
          'lost leads', 'wrong number', 'dropped', 'pending'
        )
        or exists (
          select 1
          from public.admissions a
          where a.lead_id = l.id
            and lower(regexp_replace(coalesce(a.stage::text, ''), '[_-]+', ' ', 'g')) in (
              'admitted', 'admission', 'admission confirmed', 'admitted student',
              'applied/admitted', 'accepted', 'offer made', 'acceptance paid',
              'acceptance fee paid', 'paid acceptance fee', 'enrolled',
              'registered', 'registration complete', 'student registered'
            )
        )
        or exists (
          select 1
          from public.engagement_interactions i
          where i.lead_id = l.id
            and lower(regexp_replace(coalesce(i.outcome::text, ''), '[_-]+', ' ', 'g')) in (
              'admitted', 'admission', 'admission confirmed', 'admitted student',
              'applied/admitted', 'accepted', 'offer made', 'acceptance paid',
              'acceptance fee paid', 'paid acceptance fee', 'application fee paid',
              'paid application fee', 'applied', 'enrolled', 'registered',
              'registration complete', 'student registered'
            )
        )
      )
  );
$function$;

revoke all on function private.is_salesperson() from public, anon;
revoke all on function private.is_student_enrolment_lead(uuid) from public, anon;
grant execute on function private.is_salesperson() to authenticated;
grant execute on function private.is_student_enrolment_lead(uuid) to authenticated;

drop policy if exists leads_student_enrolment_salesperson_read on public.leads;
create policy leads_student_enrolment_salesperson_read
  on public.leads for select to authenticated
  using (private.is_salesperson() and private.is_student_enrolment_lead(id));

drop policy if exists leads_student_enrolment_salesperson_update on public.leads;
create policy leads_student_enrolment_salesperson_update
  on public.leads for update to authenticated
  using (private.is_salesperson() and private.is_student_enrolment_lead(id))
  with check (private.is_salesperson() and private.is_student_enrolment_lead(id));

drop policy if exists admissions_student_enrolment_salesperson_read on public.admissions;
create policy admissions_student_enrolment_salesperson_read
  on public.admissions for select to authenticated
  using (private.is_salesperson() and private.is_student_enrolment_lead(lead_id));

drop policy if exists admissions_student_enrolment_salesperson_update on public.admissions;
create policy admissions_student_enrolment_salesperson_update
  on public.admissions for update to authenticated
  using (private.is_salesperson() and private.is_student_enrolment_lead(lead_id))
  with check (private.is_salesperson() and private.is_student_enrolment_lead(lead_id));

create policy student_source_responses_import_insert_authorised
on public.student_source_responses
for insert
to authenticated
with check (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role::text = any (array['super_admin','admin','manager','marketing','finance'])
  )
);
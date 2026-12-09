alter table public.student_source_import_rows
  add column if not exists publish_status text not null default 'pending',
  add column if not exists published_response_id uuid references public.student_source_responses(id) on delete set null,
  add column if not exists published_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'student_source_import_rows_publish_status_check'
      and conrelid = 'public.student_source_import_rows'::regclass
  ) then
    alter table public.student_source_import_rows
      add constraint student_source_import_rows_publish_status_check
      check (publish_status = any (array['pending','published','duplicate','skipped']));
  end if;
end $$;

create index if not exists student_source_import_rows_publish_status_idx
  on public.student_source_import_rows (batch_id, publish_status);

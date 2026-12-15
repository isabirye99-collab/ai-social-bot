-- Allow authenticated CRM users to attempt source-response inserts.
-- Row-level security remains enabled and the existing authorised-import policy
-- restricts inserts to approved CRM roles.
GRANT INSERT ON TABLE public.student_source_responses TO authenticated;

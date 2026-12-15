-- Split the combined Call Centre & WhatsApp module into independently navigable modules.
-- Preserve existing permissions while granting both new modules anywhere the combined
-- engagement module had been explicitly assigned.
DO $$
DECLARE column_type text;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod)
    INTO column_type
  FROM pg_attribute a
  WHERE a.attrelid = 'public.profiles'::regclass
    AND a.attname = 'module_permissions'
    AND NOT a.attisdropped;

  IF column_type = 'text[]' THEN
    UPDATE public.profiles
    SET module_permissions = ARRAY(
      SELECT DISTINCT permission
      FROM unnest(module_permissions || ARRAY['call_centre','whatsapp']::text[]) AS permission
      ORDER BY permission
    )
    WHERE module_permissions IS NOT NULL
      AND 'engagement' = ANY(module_permissions);
  ELSIF column_type = 'jsonb' THEN
    UPDATE public.profiles
    SET module_permissions = (
      SELECT jsonb_agg(DISTINCT value ORDER BY value)
      FROM jsonb_array_elements_text(module_permissions || '["call_centre","whatsapp"]'::jsonb) AS value
    )
    WHERE module_permissions IS NOT NULL
      AND module_permissions ? 'engagement';
  END IF;
END $$;

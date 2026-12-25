-- TEST ONLY. Do not apply to production until dependency, backup and restore gates pass.
BEGIN;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pin_identities ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.messages, public.pin_identities FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Allow public read write" ON public.messages;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename IN ('messages','pin_identities')) THEN
    RAISE EXCEPTION 'Unexpected policies: review before proceeding';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated']) r CROSS JOIN unnest(ARRAY['public.messages','public.pin_identities']) t WHERE has_table_privilege(r,t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r,t,'SELECT,INSERT,UPDATE,REFERENCES')) THEN
    RAISE EXCEPTION 'Residual client privileges';
  END IF;
END $$;
COMMIT;

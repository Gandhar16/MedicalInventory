\set ON_ERROR_STOP on
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE 'CREATE ROLE anon NOLOGIN'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE 'CREATE ROLE authenticated NOLOGIN'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN
    EXECUTE 'CREATE ROLE service_role NOLOGIN BYPASSRLS';
  ELSE
    EXECUTE 'ALTER ROLE service_role BYPASSRLS';
  END IF;
END;
$$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  'SELECT nullif(current_setting(''request.jwt.claim.sub'', true),'''')::uuid';
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;

\ir ../supabase/migrations/202612040001_accounts_and_facility_scope.sql

INSERT INTO auth.users(id) VALUES
  ('00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000003');

INSERT INTO public.facilities(id,name,type,parent_id) VALUES
  ('cds','CDS','CDS',NULL),
  ('kds','Kalyan DS','DS','cds'),
  ('dds','Dombivli DS','DS','cds'),
  ('x','UPHC X','UPHC','kds'),
  ('y','UPHC Y','UPHC','kds'),
  ('z','UPHC Z','UPHC','dds'),
  ('a','HWC A','HWC','x'),
  ('b','HWC B','HWC','x'),
  ('c','HWC C','HWC','y');

INSERT INTO public.user_profiles(user_id,email,display_name,role,facility_id) VALUES
  ('00000000-0000-0000-0000-000000000001','a@example.gov','HWC A','counter','a'),
  ('00000000-0000-0000-0000-000000000002','x@example.gov','UPHC X','supervisor','x'),
  ('00000000-0000-0000-0000-000000000003','kds@example.gov','Kalyan Admin','facility_admin','kds');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
DO $$
DECLARE visible_facilities text[]; visible_profiles integer;
BEGIN
  SELECT array_agg(id ORDER BY id) INTO visible_facilities FROM public.facilities;
  SELECT count(*) INTO visible_profiles FROM public.user_profiles;
  IF visible_facilities IS DISTINCT FROM ARRAY['a']::text[] THEN
    RAISE EXCEPTION 'HWC account saw facilities outside itself: %', visible_facilities;
  END IF;
  IF visible_profiles <> 1 THEN RAISE EXCEPTION 'HWC account saw another user profile'; END IF;
END;
$$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
DO $$
DECLARE visible_facilities text[]; visible_profiles integer;
BEGIN
  SELECT array_agg(id ORDER BY id) INTO visible_facilities FROM public.facilities;
  SELECT count(*) INTO visible_profiles FROM public.user_profiles;
  IF visible_facilities IS DISTINCT FROM ARRAY['a','b','x']::text[] THEN
    RAISE EXCEPTION 'UPHC account saw facilities outside its branch: %', visible_facilities;
  END IF;
  IF visible_profiles <> 1 THEN RAISE EXCEPTION 'UPHC supervisor unexpectedly saw other user profiles'; END IF;
END;
$$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
DO $$
DECLARE visible_facilities text[]; visible_profiles integer;
BEGIN
  SELECT array_agg(id ORDER BY id) INTO visible_facilities FROM public.facilities;
  SELECT count(*) INTO visible_profiles FROM public.user_profiles;
  IF visible_facilities IS DISTINCT FROM ARRAY['a','b','c','kds','x','y']::text[] THEN
    RAISE EXCEPTION 'Divisional admin saw facilities outside its branch: %', visible_facilities;
  END IF;
  IF visible_profiles <> 3 THEN RAISE EXCEPTION 'Divisional admin could not see its descendant accounts'; END IF;
END;
$$;
RESET ROLE;

SET LOCAL ROLE service_role;
DO $$
DECLARE visible text[]; may_assign boolean;
BEGIN
  SELECT array_agg(id ORDER BY id) INTO visible
  FROM public.account_scope_sites('00000000-0000-0000-0000-000000000003');
  IF visible IS DISTINCT FROM ARRAY['a','b','c','kds','x','y']::text[] THEN
    RAISE EXCEPTION 'Account scope RPC returned a wrong branch: %', visible;
  END IF;
  SELECT public.can_assign_account('a','counter','00000000-0000-0000-0000-000000000003') INTO may_assign;
  IF may_assign IS DISTINCT FROM true THEN RAISE EXCEPTION 'Kalyan admin could not assign a descendant HWC account'; END IF;
  SELECT public.can_assign_account('z','counter','00000000-0000-0000-0000-000000000003') INTO may_assign;
  IF may_assign IS DISTINCT FROM false THEN RAISE EXCEPTION 'Kalyan admin could assign an account in Dombivli'; END IF;
END;
$$;
RESET ROLE;

ROLLBACK;

-- ROLLBACK C3. لا يمس بيانات ولا كائنات حالية.
-- ما لا يعيده التراجع عمداً: (أ) لا يعيد منح الصلاحيات الأربع لـservice_role لأنها لم تُسحب أصلاً؛
-- (ب) لا يعيد PUBLIC EXECUTE على rls_auto_enable إلا بالأمر الصريح أدناه (يُعاد لـPUBLIC فقط كما كان)، ولا يمنح anon/authenticated منفصلاً.
BEGIN;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT TRUNCATE, REFERENCES, TRIGGER ON TABLES TO anon, authenticated;
DO $m$
BEGIN
  IF current_setting('server_version_num')::int >= 170000 THEN
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT MAINTAIN ON TABLES TO anon, authenticated';
  END IF;
END $m$;
DO $f$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p
            WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
              AND p.proname IN ('rls_auto_enable','zahla_freeze_approved_ai_command','zahla_guard_ai_command_input')
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO PUBLIC', r.sig);
  END LOOP;
END $f$;
COMMIT;

-- ZAHLA Security Migration C2 — أقل صلاحية على جداول الإدارة + تنظيف سياسات {public}.
-- يسحب: INSERT/UPDATE/DELETE/TRUNCATE من authenticated وanon على point_operations وai_employee_performance (القراءة لـauthenticated باقية).
-- لا يمس: ai_tasks وai_reports (الإدارة تكتب فيهما)، service_role، البيانات، الأرصدة، الأسعار.
-- ملاحظة تقنية: has_table_privilege بعدة صلاحيات = "أي واحدة"؛ لذلك كل تحقق إيجابي هنا يتم لكل صلاحية على حدة (pg_temp.has_all)،
-- وتحققات المنع تشمل صلاحيات الأعمدة (has_any_column_privilege).
-- شرط: C1 مطبق. rollback: 20261219000310_security_c2_least_privilege.rollback.sql
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.has_all(r text, t text, privs text) RETURNS boolean LANGUAGE plpgsql AS $f$
DECLARE p text;
BEGIN
  FOREACH p IN ARRAY string_to_array(privs, ',') LOOP
    IF NOT has_table_privilege(r, t, trim(p)) THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END $f$;

DO $pre$
DECLARE w text; t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname='zahla_audit_insert' AND pronamespace='public'::regnamespace) THEN
    RAISE EXCEPTION 'C2 يتطلب A/B/C1 أولاً';
  END IF;
  FOREACH t IN ARRAY ARRAY['point_operations','ai_employee_performance','ai_reports','ai_tasks'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN RAISE EXCEPTION 'C2: الجدول % غير موجود', t; END IF;
    IF NOT pg_temp.has_all('service_role', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE') THEN
      RAISE EXCEPTION 'C2: service_role ينقصه صلاحية على % (لا يجوز المتابعة)', t;
    END IF;
  END LOOP;
  IF NOT pg_temp.has_all('authenticated','public.ai_tasks','SELECT,INSERT,UPDATE,DELETE') OR NOT pg_temp.has_all('authenticated','public.ai_reports','SELECT,INSERT,UPDATE') THEN
    RAISE EXCEPTION 'C2: صلاحيات كتابة الإدارة على ai_tasks/ai_reports ليست كما هو متوقع قبل التطبيق';
  END IF;
  -- دوال INVOKER ينفذها anon/authenticated وتكتب في الجدولين المقيَّدين: سحب الكتابة يكسرها
  SELECT string_agg(DISTINCT p.proname, ', ') INTO w FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prokind = 'f' AND NOT p.prosecdef
     AND p.prosrc ~* '(insert\s+into|update|delete\s+from|truncate(\s+table)?)\s+(only\s+)?(public\.)?(point_operations|ai_employee_performance)\M'
     AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  IF w IS NOT NULL THEN RAISE EXCEPTION 'C2: دوال INVOKER ينفذها anon/authenticated تكتب في الجدولين المقيَّدين: %', w; END IF;
END $pre$;

-- 1) الكتابة الكاملة (إدراج/تعديل/حذف/تفريغ) ممنوعة من المتصفح على الجدولين
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.point_operations FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.ai_employee_performance FROM authenticated, anon;
-- 2) anon بلا أي صلاحية على الجداول الأربعة (كان بلا صلاحية فعلاً؛ احتياطي)
REVOKE ALL ON public.point_operations, public.ai_employee_performance, public.ai_reports, public.ai_tasks FROM anon;

-- 3) سياسات is_super_admin() على {public} → authenticated (تنظيف؛ السلوك نفسه)
DO $do$
DECLARE r record;
BEGIN
  FOR r IN SELECT schemaname, tablename, policyname FROM pg_policies
           WHERE schemaname = 'public' AND tablename IN ('ai_employee_performance','ai_reports','ai_tasks','point_operations')
             AND roles = '{public}' AND (coalesce(qual,'') ILIKE '%is_super_admin()%' OR coalesce(with_check,'') ILIKE '%is_super_admin()%')
  LOOP
    EXECUTE format('ALTER POLICY %I ON %I.%I TO authenticated', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $do$;

DO $post$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['point_operations','ai_employee_performance'] LOOP
    IF has_any_column_privilege('authenticated', 'public.' || t, 'INSERT,UPDATE') OR has_table_privilege('authenticated', 'public.' || t, 'DELETE')
       OR has_table_privilege('authenticated', 'public.' || t, 'TRUNCATE') THEN
      RAISE EXCEPTION 'C2: ما زالت كتابة authenticated ممنوحة على %', t;
    END IF;
    IF has_any_column_privilege('anon', 'public.' || t, 'INSERT,UPDATE,SELECT,REFERENCES') OR has_table_privilege('anon', 'public.' || t, 'DELETE,TRUNCATE,SELECT') THEN
      RAISE EXCEPTION 'C2: anon ما زال يملك صلاحية على %', t;
    END IF;
    IF NOT has_table_privilege('authenticated', 'public.' || t, 'SELECT') THEN RAISE EXCEPTION 'C2: فُقدت القراءة على %', t; END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['ai_reports','ai_tasks'] LOOP
    IF has_any_column_privilege('anon', 'public.' || t, 'INSERT,UPDATE,SELECT,REFERENCES') OR has_table_privilege('anon', 'public.' || t, 'DELETE,TRUNCATE,SELECT') THEN
      RAISE EXCEPTION 'C2: anon ما زال يملك صلاحية على %', t;
    END IF;
  END LOOP;
  -- كتابة الإدارة الحالية على ai_tasks/ai_reports يجب أن تبقى كما هي (كل صلاحية على حدة)
  IF NOT pg_temp.has_all('authenticated','public.ai_tasks','SELECT,INSERT,UPDATE,DELETE') OR NOT pg_temp.has_all('authenticated','public.ai_reports','SELECT,INSERT,UPDATE') THEN
    RAISE EXCEPTION 'C2: فُقدت صلاحية على ai_tasks/ai_reports';
  END IF;
  -- service_role يجب أن يحتفظ بكل صلاحياته بعد التطبيق (كل صلاحية على حدة)
  FOREACH t IN ARRAY ARRAY['point_operations','ai_employee_performance','ai_reports','ai_tasks'] LOOP
    IF NOT pg_temp.has_all('service_role', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE') THEN
      RAISE EXCEPTION 'C2: فُقدت صلاحية service_role على %', t;
    END IF;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || t)::regclass) THEN
      RAISE EXCEPTION 'C2: RLS غير مفعّل على %', t;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename IN ('ai_employee_performance','ai_reports','ai_tasks','point_operations') AND roles='{public}') THEN
    RAISE EXCEPTION 'C2: بقيت سياسات على {public}';
  END IF;
END $post$;
COMMIT;

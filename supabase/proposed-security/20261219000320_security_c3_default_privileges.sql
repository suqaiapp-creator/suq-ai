-- ZAHLA Security Migration C3 (نهائي) — أضيق نطاق: (1) سحب TRUNCATE/REFERENCES/TRIGGER (+MAINTAIN على PG17) من anon/authenticated
-- في Default ACL الخاص بـpostgres داخل public فقط، (2) سحب PUBLIC EXECUTE من 3 دوال Trigger/Event Trigger بعد التحقق من توقيعها ونوعها ومالكها وارتباطها.
-- لا يمس: Default ACL العام، service_role، supabase_admin، auth/storage/realtime/extensions، الكائنات الأخرى، legal_policies، البيانات.
-- rollback: 20261219000320_security_c3_default_privileges.rollback.sql
BEGIN;

CREATE TEMP TABLE c3_before(k text PRIMARY KEY, v text) ON COMMIT DROP;

-- جدول اختباري مؤقت بدور postgres: يعيد صلاحيات دور معين + حالة RLS (يُحذف فوراً)
CREATE FUNCTION pg_temp.c3_probe(r text) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE p text; res text := ''; rls boolean;
BEGIN
  SET LOCAL ROLE postgres;
  CREATE TABLE public.zahla_c3_probe(id int);
  FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] || CASE WHEN current_setting('server_version_num')::int >= 170000 THEN ARRAY['MAINTAIN'] ELSE ARRAY[]::text[] END LOOP
    IF has_table_privilege(r, 'public.zahla_c3_probe', p) THEN res := res || p || ','; END IF;
  END LOOP;
  SELECT relrowsecurity INTO rls FROM pg_class WHERE oid = 'public.zahla_c3_probe'::regclass;
  DROP TABLE public.zahla_c3_probe;
  RESET ROLE;
  RETURN res || '|rls=' || rls::text;
END $f$;

DO $pre$
DECLARE fn text; r record; n int; sig text; cnt int;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
              WHERE d.defaclnamespace = 0 AND d.defaclrole = 'postgres'::regrole AND d.defaclobjtype = 'r'
                AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole)) THEN
    RAISE EXCEPTION 'C3: يوجد Default ACL عام لـpostgres يمنح PUBLIC/anon/authenticated على الجداول؛ يحتاج مراجعة منفصلة (لن يُعدَّل هنا)';
  END IF;

  -- كل دالة: وجود بالتوقيع الدقيق () دون overloads، النوع، المالك، الارتباط المتوقع
  FOREACH fn IN ARRAY ARRAY['rls_auto_enable','zahla_freeze_approved_ai_command','zahla_guard_ai_command_input'] LOOP
    SELECT count(*) INTO cnt FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = fn;
    IF cnt <> 1 THEN RAISE EXCEPTION 'C3: المتوقع دالة واحدة بالاسم % في public، الموجود %', fn, cnt; END IF;
    IF to_regprocedure('public.' || fn || '()') IS NULL THEN RAISE EXCEPTION 'C3: توقيع public.%() غير موجود (لها معاملات؟)', fn; END IF;
    SELECT p.oid, p.prorettype::regtype::text AS rt, p.proowner::regrole::text AS ow, p.prokind AS kd INTO r FROM pg_proc p WHERE p.oid = to_regprocedure('public.' || fn || '()');
    IF r.kd <> 'f' THEN RAISE EXCEPTION 'C3: % ليست دالة عادية', fn; END IF;
    IF r.ow <> 'postgres' THEN RAISE EXCEPTION 'C3: مالك % ليس postgres (%)', fn, r.ow; END IF;
    IF EXISTS (SELECT 1 FROM pg_proc q WHERE q.pronamespace = 'public'::regnamespace AND q.oid <> r.oid AND q.prosrc ~* ('\m' || fn || '\M')) THEN
      RAISE EXCEPTION 'C3: دالة أخرى تستدعي % بالاسم؛ تحتاج مراجعة', fn;
    END IF;
    IF fn = 'rls_auto_enable' THEN
      IF r.rt <> 'event_trigger' THEN RAISE EXCEPTION 'C3: rls_auto_enable نوعها % وليس event_trigger', r.rt; END IF;
      SELECT count(*) INTO cnt FROM pg_event_trigger e WHERE e.evtfoid = r.oid AND e.evtenabled = 'O';
      IF cnt < 1 THEN RAISE EXCEPTION 'C3: لا Event Trigger مفعّل مرتبط بـrls_auto_enable'; END IF;
    ELSE
      IF r.rt <> 'trigger' THEN RAISE EXCEPTION 'C3: % نوعها % وليس trigger', fn, r.rt; END IF;
      SELECT count(*) INTO cnt FROM pg_trigger t WHERE t.tgfoid = r.oid AND NOT t.tgisinternal;
      IF cnt <> 1 THEN RAISE EXCEPTION 'C3: المتوقع Trigger واحد يستخدم %، الموجود %', fn, cnt; END IF;
      SELECT count(*) INTO cnt FROM pg_trigger t WHERE t.tgfoid = r.oid AND NOT t.tgisinternal AND t.tgenabled = 'O'
         AND t.tgrelid = 'public.ai_employee_commands'::regclass AND t.tgname = fn;
      IF cnt <> 1 THEN RAISE EXCEPTION 'C3: الـTrigger % ليس مفعّلاً على public.ai_employee_commands باسمه المتوقع', fn; END IF;
    END IF;
  END LOOP;
  IF to_regclass('public.legal_policies') IS NULL OR NOT has_table_privilege('anon', 'public.legal_policies', 'SELECT') THEN
    RAISE EXCEPTION 'C3: قراءة legal_policies للزوار غير موجودة قبل التطبيق؛ راجع';
  END IF;

  -- لقطة "قبل": صلاحيات الجدول الجديد لكل دور، وسائر Default ACL (غير postgres/public)، وإدخالات service_role
  INSERT INTO c3_before VALUES ('probe_service_role', pg_temp.c3_probe('service_role'));
  INSERT INTO c3_before VALUES ('probe_anon', pg_temp.c3_probe('anon'));
  INSERT INTO c3_before VALUES ('probe_authenticated', pg_temp.c3_probe('authenticated'));
  INSERT INTO c3_before SELECT 'other_default_acl', coalesce(md5(string_agg(d.defaclrole::regrole::text || '/' || d.defaclnamespace::text || '/' || d.defaclobjtype::text || '/' || d.defaclacl::text, ';' ORDER BY d.oid)), '')
     FROM pg_default_acl d WHERE NOT (d.defaclrole = 'postgres'::regrole AND d.defaclnamespace = 'public'::regnamespace);
  INSERT INTO c3_before SELECT 'service_role_default', coalesce(string_agg(d.defaclnamespace::text || '/' || d.defaclobjtype::text || '/' || a.privilege_type, ',' ORDER BY d.defaclnamespace::text, d.defaclobjtype, a.privilege_type), '')
     FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a WHERE a.grantee = 'service_role'::regrole;
END $pre$;

-- 1) الجداول المستقبلية (postgres داخل public فقط)
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon, authenticated;
DO $m$
BEGIN
  IF current_setting('server_version_num')::int >= 170000 THEN
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE MAINTAIN ON TABLES FROM anon, authenticated';
  END IF;
END $m$;

-- 2) الدوال الثلاث: لا PUBLIC EXECUTE (تشغيل Trigger/Event Trigger لا يتطلب EXECUTE للمستدعي)
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.zahla_freeze_approved_ai_command() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.zahla_guard_ai_command_input() FROM PUBLIC, anon, authenticated;

-- تحقق داخل المعاملة قبل COMMIT (أي انحراف يتراجع كل شيء)
DO $post$
DECLARE a text; au text; sr text; b_sr text; fn text; ok_rls boolean; x text;
BEGIN
  a  := pg_temp.c3_probe('anon');
  au := pg_temp.c3_probe('authenticated');
  sr := pg_temp.c3_probe('service_role');
  SELECT v INTO b_sr FROM c3_before WHERE k = 'probe_service_role';
  IF split_part(a, '|', 1) ~ '(TRUNCATE|REFERENCES|TRIGGER|MAINTAIN)' OR split_part(au, '|', 1) ~ '(TRUNCATE|REFERENCES|TRIGGER|MAINTAIN)' THEN
    RAISE EXCEPTION 'C3: جدول جديد ما زال يحصل anon/authenticated على صلاحيات زائدة (anon=% / authenticated=%)', a, au;
  END IF;
  IF split_part(a, '|', 1) ~ '(SELECT|INSERT|UPDATE|DELETE)' OR split_part(au, '|', 1) ~ '(SELECT|INSERT|UPDATE|DELETE)' THEN
    RAISE EXCEPTION 'C3: جدول جديد يحصل تلقائياً على DML لـanon/authenticated (anon=% / authenticated=%)', a, au;
  END IF;
  IF sr IS DISTINCT FROM b_sr THEN RAISE EXCEPTION 'C3: تغيّرت صلاحيات service_role الافتراضية على الجدول الجديد (قبل=% بعد=%)', b_sr, sr; END IF;
  ok_rls := (split_part(a, '|rls=', 2))::boolean;
  IF NOT ok_rls THEN RAISE EXCEPTION 'C3: RLS لم يُفعَّل تلقائياً على جدول جديد (Event Trigger rls_auto_enable)'; END IF;
  SELECT v INTO x FROM c3_before WHERE k = 'other_default_acl';
  IF x IS DISTINCT FROM (SELECT coalesce(md5(string_agg(d.defaclrole::regrole::text || '/' || d.defaclnamespace::text || '/' || d.defaclobjtype::text || '/' || d.defaclacl::text, ';' ORDER BY d.oid)), '')
                           FROM pg_default_acl d WHERE NOT (d.defaclrole = 'postgres'::regrole AND d.defaclnamespace = 'public'::regnamespace)) THEN
    RAISE EXCEPTION 'C3: تغيّرت Default ACL خارج postgres/public';
  END IF;
  SELECT v INTO x FROM c3_before WHERE k = 'service_role_default';
  IF x IS DISTINCT FROM (SELECT coalesce(string_agg(d.defaclnamespace::text || '/' || d.defaclobjtype::text || '/' || a2.privilege_type, ',' ORDER BY d.defaclnamespace::text, d.defaclobjtype, a2.privilege_type), '')
                           FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a2 WHERE a2.grantee = 'service_role'::regrole) THEN
    RAISE EXCEPTION 'C3: تغيّرت Default ACL الخاصة بـservice_role';
  END IF;
  FOREACH fn IN ARRAY ARRAY['public.rls_auto_enable()','public.zahla_freeze_approved_ai_command()','public.zahla_guard_ai_command_input()'] LOOP
    IF has_function_privilege('anon', fn::regprocedure, 'EXECUTE') OR has_function_privilege('authenticated', fn::regprocedure, 'EXECUTE') THEN
      RAISE EXCEPTION 'C3: ما زال EXECUTE ممنوحاً على %', fn;
    END IF;
  END LOOP;
  IF NOT has_table_privilege('anon', 'public.legal_policies', 'SELECT') THEN RAISE EXCEPTION 'C3: فُقدت قراءة legal_policies للزوار'; END IF;
END $post$;
COMMIT;

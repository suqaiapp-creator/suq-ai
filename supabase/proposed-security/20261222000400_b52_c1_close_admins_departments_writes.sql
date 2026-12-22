-- ZAHLA B5.2-C1 (v3) — إغلاق مسار الكتابة المباشرة من المتصفح على admins وdepartments فقط (لهما دوال بديلة كاملة تُدقَّق).
-- ملاحظة وصف: كتابة Super Admin المباشرة الحالية مسار يتجاوز التدقيق والدوال الجديدة، وليس ثغرة استغلال مثبتة من مستخدم عادي؛ يُغلق بعد تجهيز البدائل.
-- ai_employees ليس هنا عمداً (صفحات قديمة تكتب فيه؛ C2 بعد D).
-- شروط التطبيق: A وB1 وB2 ناجحة + الفحص الأمني + تحويل /admin/team إلى الدوال + موافقتك الصريحة.
-- يحفظ لقطة كاملة للامتيازات السابقة (جدولية وعمودية مع grant option) في zahla_rollback ليعيد Rollback ما كان موجوداً فعلاً.
BEGIN;
DO $pre$ BEGIN
  IF to_regprocedure('public.staff_set_status(uuid,text,text)') IS NULL OR to_regprocedure('public.staff_upsert_department(uuid,text,text,text)') IS NULL
     OR to_regprocedure('public.staff_invitation_complete(uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'B5.2-C1: الدوال البديلة غير موجودة'; END IF;
END $pre$;
CREATE SCHEMA IF NOT EXISTS zahla_rollback;
REVOKE ALL ON SCHEMA zahla_rollback FROM PUBLIC, anon, authenticated;
DO $bk$ DECLARE ts text := to_char(now(),'YYYYMMDD_HH24MISS'); BEGIN
  EXECUTE format($q$CREATE TABLE zahla_rollback.%I AS SELECT c.relname::text AS tbl, CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END AS grantee, x.privilege_type, x.is_grantable, pg_get_userbyid(x.grantor) AS grantor
     FROM pg_class c, aclexplode(c.relacl) x WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('admins','departments')$q$, 'b52_c1_acl_before_'||ts);
  EXECUTE format($q$CREATE TABLE zahla_rollback.%I AS SELECT c.relname::text AS tbl, a.attname::text AS col, CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END AS grantee, x.privilege_type, x.is_grantable, pg_get_userbyid(x.grantor) AS grantor
     FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid, aclexplode(a.attacl) x WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('admins','departments') AND a.attacl IS NOT NULL AND NOT a.attisdropped$q$, 'b52_c1_colacl_before_'||ts);
END $bk$;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.admins, public.departments FROM authenticated, anon, PUBLIC;
DO $m$ BEGIN
  IF current_setting('server_version_num')::int >= 170000 THEN
    EXECUTE 'REVOKE MAINTAIN ON public.admins, public.departments FROM authenticated, anon, PUBLIC';
  END IF;
END $m$;
DO $c$ DECLARE r record; BEGIN
  FOR r IN SELECT c.relname, a.attname FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
           WHERE c.relnamespace='public'::regnamespace AND c.relname IN ('admins','departments') AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL LOOP
    EXECUTE format('REVOKE INSERT (%2$I), UPDATE (%2$I), REFERENCES (%2$I) ON public.%1$I FROM authenticated, anon, PUBLIC', r.relname, r.attname);
  END LOOP;
END $c$;
DO $v$ DECLARE bad text; BEGIN
  SELECT string_agg(t||':'||p||':'||ro, ', ') INTO bad FROM unnest(array['admins','departments']) t,
     unnest(array['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] || CASE WHEN current_setting('server_version_num')::int >= 170000 THEN array['MAINTAIN'] ELSE array[]::text[] END) p, unnest(array['anon','authenticated']) ro
   WHERE has_table_privilege(ro, 'public.'||t, p);
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'B5.2-C1: ما زالت امتيازات: %', bad; END IF;
  SELECT string_agg(c.relname||':'||x.privilege_type, ', ') INTO bad FROM pg_class c, aclexplode(c.relacl) x
   WHERE c.relnamespace='public'::regnamespace AND c.relname IN ('admins','departments') AND (x.grantee = 0 OR pg_get_userbyid(x.grantee) IN ('anon','authenticated')) AND x.privilege_type <> 'SELECT';
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'B5.2-C1: ACL متبقٍ: %', bad; END IF;
  SELECT string_agg(c.relname||'.'||a.attname, ', ') INTO bad FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid, aclexplode(a.attacl) x
   WHERE c.relnamespace='public'::regnamespace AND c.relname IN ('admins','departments') AND a.attacl IS NOT NULL AND (x.grantee = 0 OR pg_get_userbyid(x.grantee) IN ('anon','authenticated')) AND x.privilege_type <> 'SELECT';
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'B5.2-C1: منح عمودي متبقٍ: %', bad; END IF;
END $v$;
COMMIT;

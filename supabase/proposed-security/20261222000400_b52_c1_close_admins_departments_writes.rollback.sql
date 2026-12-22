-- Rollback C1 (v3): يعيد من اللقطة الأحدث فقط ما كان ممنوحاً فعلاً لـ authenticated/anon/PUBLIC على admins وdepartments (جدولياً وعمودياً، مع WITH GRANT OPTION إن وُجد).
-- حدود: (1) قرار صريح: هذا الاسترجاع يعيد فتح مسار كتابة المتصفح الذي يتجاوز التدقيق، فلا يُشغَّل إلا بقرار منك.
-- (2) المانح (grantor) الأصلي لا يُستعاد حرفياً: يصير المنفّذ الحالي. (3) لا يمسّ أي دور غير authenticated/anon/PUBLIC ولا المالك ولا السياسات (C1 لم يغيّرها). (4) لا يمنح شيئاً غير ما في اللقطة.
BEGIN;
DO $r$ DECLARE bk text; bc text; x record; BEGIN
  SELECT table_name INTO bk FROM information_schema.tables WHERE table_schema='zahla_rollback' AND table_name LIKE 'b52_c1_acl_before_%' ORDER BY table_name DESC LIMIT 1;
  SELECT table_name INTO bc FROM information_schema.tables WHERE table_schema='zahla_rollback' AND table_name LIKE 'b52_c1_colacl_before_%' ORDER BY table_name DESC LIMIT 1;
  IF bk IS NULL OR bc IS NULL THEN RAISE EXCEPTION 'لا توجد لقطة امتيازات قبل C1'; END IF;
  FOR x IN EXECUTE format($q$SELECT tbl, grantee, privilege_type, is_grantable FROM zahla_rollback.%I WHERE grantee IN ('authenticated','anon','PUBLIC')$q$, bk) LOOP
    EXECUTE format('GRANT %s ON public.%I TO %s %s', x.privilege_type, x.tbl, CASE WHEN x.grantee='PUBLIC' THEN 'PUBLIC' ELSE quote_ident(x.grantee) END, CASE WHEN x.is_grantable THEN 'WITH GRANT OPTION' ELSE '' END);
  END LOOP;
  FOR x IN EXECUTE format($q$SELECT tbl, col, grantee, privilege_type, is_grantable FROM zahla_rollback.%I WHERE grantee IN ('authenticated','anon','PUBLIC')$q$, bc) LOOP
    EXECUTE format('GRANT %s (%I) ON public.%I TO %s %s', x.privilege_type, x.col, x.tbl, CASE WHEN x.grantee='PUBLIC' THEN 'PUBLIC' ELSE quote_ident(x.grantee) END, CASE WHEN x.is_grantable THEN 'WITH GRANT OPTION' ELSE '' END);
  END LOOP;
END $r$;
COMMIT;

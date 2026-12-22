-- ROLLBACK C2 (لا يمس بيانات). anon لا يُعاد له شيء (أضيق من الأصل عمداً). لا يُعاد DELETE/TRUNCATE على point_operations لأنهما لم يكونا ممنوحين أصلاً.
BEGIN;
GRANT INSERT, UPDATE ON public.point_operations TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.ai_employee_performance TO authenticated;
DO $do$
DECLARE r record;
BEGIN
  FOR r IN SELECT schemaname, tablename, policyname FROM pg_policies
           WHERE schemaname = 'public' AND tablename IN ('ai_employee_performance','ai_reports','ai_tasks','point_operations')
             AND roles = '{authenticated}' AND (coalesce(qual,'') ILIKE '%is_super_admin()%' OR coalesce(with_check,'') ILIKE '%is_super_admin()%')
  LOOP
    EXECUTE format('ALTER POLICY %I ON %I.%I TO public', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $do$;
COMMIT;

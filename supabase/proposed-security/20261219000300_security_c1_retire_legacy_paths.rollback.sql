-- ROLLBACK C1 (لا يمس بيانات). يعيد المسارات القديمة إلى authenticated وservice_role.
-- ملاحظة: لا يعيد المنح إلى anon/PUBLIC (أضيق من الوضع الافتراضي الأصلي عمداً). والبند 3 (الأرصدة/الدفتر) لا يُعاد لأنه كان بلا أثر.
BEGIN;
DO $do$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname IN ('admin_adjust_points', 'set_account_status')
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.sig);
  END LOOP;
END $do$;
GRANT INSERT ON public.activity_logs TO authenticated;
ALTER POLICY "Super admins can create activity" ON public.activity_logs WITH CHECK (public.is_super_admin());
COMMIT;

-- ZAHLA Security Migration C1 — إغلاق المسارات القديمة (تضييق صلاحيات فقط، لا حذف دوال ولا بيانات).
-- شرط التطبيق: A وB مطبقان ومفحوصان، وصفحات التطبيق المنشورة تستعمل الدوال الجديدة (بُحث نصياً: لا استدعاء للدوال القديمة في app/lib).
-- ما يفعله:
--  1) سحب EXECUTE من admin_adjust_points وset_account_status القديمتين (PUBLIC وanon وauthenticated وservice_role)؛ تبقيان لمالك الدالة فقط.
--  2) سحب INSERT المباشر على activity_logs من authenticated (الكتابة عبر log_admin_activity / الدوال الذرية / service_role)،
--     وتقييد سياسة الإدراج بربط user_id بالجلسة (حزام ثانٍ لو أُعيد المنح).
--  3) تأكيد (سحب احتياطي) أن authenticated/anon بلا كتابة مباشرة على user_points وpoint_transactions (متوقع: لا تغيير).
-- لا يمس: أسعار العمليات، الأرصدة، السجلات، صلاحيات Supabase الداخلية (storage/auth/realtime/extensions)، ولا default privileges.
-- يتوقف قبل أي تغيير إن وُجد اعتماد داخل القاعدة (دالة/عرض/سياسة تستعمل الدوال القديمة، أو دالة INVOKER تكتب في activity_logs
-- وينفذها anon/authenticated). دوال INVOKER التي ينفذها service_role/postgres فقط (مثل resolve_uncertain_ai_employee_chat_request) لا تتأثر.
-- rollback: 20261219000300_security_c1_retire_legacy_paths.rollback.sql
BEGIN;

DO $pre$
DECLARE dep text; w text;
BEGIN
  IF to_regprocedure('public.log_admin_activity(text,text,uuid,text,uuid,uuid,jsonb)') IS NULL
     OR to_regprocedure('public.request_points_adjustment(uuid,text,numeric,text,uuid,uuid,jsonb)') IS NULL
     OR to_regprocedure('public.set_account_status_v2(uuid,text,text)') IS NULL
     OR to_regprocedure('public.admin_apply_product_decision(uuid,jsonb,jsonb,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'C1 يتطلب تطبيق A وB أولاً';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.log_admin_activity(text,text,uuid,text,uuid,uuid,jsonb)'::regprocedure, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.request_points_adjustment(uuid,text,numeric,text,uuid,uuid,jsonb)'::regprocedure, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.set_account_status_v2(uuid,text,text)'::regprocedure, 'EXECUTE') THEN
    RAISE EXCEPTION 'C1: الدوال الجديدة غير ممنوحة لـauthenticated؛ لا يجوز سحب القديمة قبل ذلك';
  END IF;

  -- اعتماد داخل القاعدة على الدوال القديمة (دوال أخرى أو عروض أو سياسات)
  SELECT string_agg(DISTINCT p.proname, ', ') INTO dep FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ('admin_adjust_points', 'set_account_status')
     AND p.prosrc ~* '(admin_adjust_points|set_account_status([^_a-z0-9]|$))';
  IF dep IS NOT NULL THEN RAISE EXCEPTION 'C1: دوال تعتمد على الدوال القديمة ويجب مراجعتها أولاً: %', dep; END IF;
  SELECT string_agg(DISTINCT v.viewname, ', ') INTO dep FROM pg_views v
   WHERE v.schemaname = 'public' AND v.definition ~* '(admin_adjust_points|set_account_status([^_a-z0-9]|$))';
  IF dep IS NOT NULL THEN RAISE EXCEPTION 'C1: عروض تعتمد على الدوال القديمة: %', dep; END IF;
  SELECT string_agg(DISTINCT pl.policyname || '@' || pl.tablename, ', ') INTO dep FROM pg_policies pl
   WHERE pl.schemaname = 'public' AND (coalesce(pl.qual,'') || ' ' || coalesce(pl.with_check,'')) ~* '(admin_adjust_points|set_account_status([^_a-z0-9]|$))';
  IF dep IS NOT NULL THEN RAISE EXCEPTION 'C1: سياسات تعتمد على الدوال القديمة: %', dep; END IF;

  -- دوال INVOKER (تعمل بصلاحية المستدعي) تكتب في activity_logs: سحب INSERT من anon/authenticated يكسر كل دالة منها
  -- يستطيع هذان الدوران تنفيذها. أما الدالة التي لا ينفذها إلا postgres/service_role فلا تتأثر (C1 لا يمس service_role)،
  -- والتقييم هنا بالصلاحية الفعلية الحالية لا بالاسم (لا استثناءات يدوية).
  SELECT string_agg(DISTINCT p.proname, ', ') INTO w FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prokind = 'f' AND NOT p.prosecdef
     AND p.prosrc ~* 'insert\s+into\s+(public\.)?activity_logs'
     AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  IF w IS NOT NULL THEN RAISE EXCEPTION 'C1: دوال INVOKER قابلة للتنفيذ من anon/authenticated تكتب في activity_logs وستتعطل بسحب INSERT: %', w; END IF;
  -- الدوال التي تعتمد على INSERT لدور service_role يجب أن يبقى له هذا الحق
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.prokind = 'f' AND NOT p.prosecdef
               AND p.prosrc ~* 'insert\s+into\s+(public\.)?activity_logs' AND has_function_privilege('service_role', p.oid, 'EXECUTE'))
     AND NOT has_table_privilege('service_role', 'public.activity_logs', 'INSERT') THEN
    RAISE EXCEPTION 'C1: service_role بلا INSERT على activity_logs بينما توجد دوال تعتمد عليه';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='activity_logs' AND policyname='Super admins can create activity') THEN
    RAISE EXCEPTION 'C1: سياسة "Super admins can create activity" غير موجودة على activity_logs (راجع الوضع الفعلي أولاً)';
  END IF;
END $pre$;

-- 1) الدوال القديمة: لمالك الدالة فقط
DO $do$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname IN ('admin_adjust_points', 'set_account_status')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', r.sig);
  END LOOP;
END $do$;

-- 2) activity_logs: لا إدراج مباشر من المتصفح
ALTER POLICY "Super admins can create activity" ON public.activity_logs
  WITH CHECK (public.is_super_admin() AND user_id = (SELECT auth.uid()));
REVOKE INSERT ON public.activity_logs FROM authenticated, anon;

-- 3) الأرصدة والدفتر: لا كتابة مباشرة من authenticated/anon (احتياطي؛ متوقع بلا أثر)
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.user_points FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.point_transactions FROM authenticated, anon;

-- تحقق داخل المعاملة: أي انحراف يوقف التطبيق ويتراجع كل شيء
DO $post$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid, p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname IN ('admin_adjust_points', 'set_account_status')
  LOOP
    IF has_function_privilege('anon', r.oid, 'EXECUTE') OR has_function_privilege('authenticated', r.oid, 'EXECUTE') OR has_function_privilege('service_role', r.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'C1: ما زال EXECUTE ممنوحاً على %', r.sig;
    END IF;
  END LOOP;
  IF has_table_privilege('authenticated', 'public.activity_logs', 'INSERT') OR has_table_privilege('anon', 'public.activity_logs', 'INSERT') THEN
    RAISE EXCEPTION 'C1: ما زال INSERT ممنوحاً على activity_logs';
  END IF;
  IF has_table_privilege('authenticated', 'public.user_points', 'INSERT,UPDATE,DELETE') OR has_table_privilege('authenticated', 'public.point_transactions', 'INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'C1: ما زالت كتابة مباشرة ممنوحة على الأرصدة/الدفتر';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.log_admin_activity(text,text,uuid,text,uuid,uuid,jsonb)'::regprocedure, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.request_points_adjustment(uuid,text,numeric,text,uuid,uuid,jsonb)'::regprocedure, 'EXECUTE') THEN
    RAISE EXCEPTION 'C1: فُقدت صلاحية الدوال الجديدة';
  END IF;
  -- دوال والم/غيرها من نوع INVOKER التي تكتب في activity_logs: يجب أن يبقى service_role قادراً على الإدراج
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.prokind = 'f' AND NOT p.prosecdef
               AND p.prosrc ~* 'insert\s+into\s+(public\.)?activity_logs' AND has_function_privilege('service_role', p.oid, 'EXECUTE'))
     AND NOT has_table_privilege('service_role', 'public.activity_logs', 'INSERT') THEN
    RAISE EXCEPTION 'C1: فُقد INSERT لـservice_role على activity_logs';
  END IF;
END $post$;
COMMIT;

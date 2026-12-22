-- ZAHLA — الاستعلام النهائي للقراءة فقط (zahla-test). SELECT واحد بلا أي تعديل. انسخه كاملاً والصقه في SQL Editor ثم صدّر النتيجة CSV.
-- يغطي: فحص مطابقة المخطط لشروط Migration A/B، دالة الحماية الحالية، الصلاحيات الافتراضية، الفهارس والقيود والـ triggers،
-- أعمدة ad_* وadmins وبقية الجداول، قائمة الدوال، توزيع الأدوار (أعداد فقط)، وجود الكائنات التي تستهدفها C1–C3.
WITH
expected(tbl, col, typ) AS (VALUES
  ('activity_logs','id','uuid'),('activity_logs','user_id','uuid'),('activity_logs','shop_id','uuid'),('activity_logs','action','text'),
  ('activity_logs','entity_type','text'),('activity_logs','entity_id','uuid'),('activity_logs','description','text'),('activity_logs','metadata','jsonb'),
  ('profiles','id','uuid'),('profiles','is_super_admin','boolean'),('profiles','account_status','text'),('profiles','suspension_reason','text'),
  ('profiles','suspended_at','timestamp with time zone'),('profiles','suspended_by','uuid'),('profiles','updated_at','timestamp with time zone'),
  ('ai_employee_commands','id','uuid'),('ai_employee_commands','command_type','text'),('ai_employee_commands','input_data','jsonb'),
  ('ai_employee_commands','approval_status','text'),('ai_employee_commands','status','text'),('ai_employee_commands','started_at','timestamp with time zone'),
  ('ai_employee_commands','requires_approval','boolean'),('ai_employee_commands','ai_employee_id','uuid'),('ai_employee_commands','approved_by','uuid'),
  ('ai_employee_commands','approved_at','timestamp with time zone'),
  ('user_points','user_id','uuid'),('user_points','balance','numeric'),('user_points','total_earned','numeric'),('user_points','total_spent','numeric'),
  ('user_points','updated_at','timestamp with time zone'),
  ('point_transactions','id','uuid'),('point_transactions','user_id','uuid'),('point_transactions','shop_id','uuid'),('point_transactions','type','text'),
  ('point_transactions','amount','numeric'),('point_transactions','balance_before','numeric'),('point_transactions','balance_after','numeric'),
  ('point_transactions','operation','text'),('point_transactions','description','text'),('point_transactions','reference_type','text'),
  ('point_transactions','reference_id','uuid'),('point_transactions','provider','text'),('point_transactions','payment_status','text'),
  ('point_transactions','metadata','jsonb'),('shops','id','uuid'),('shops','owner_id','uuid')
),
rows_out AS (
  -- 1) مطابقة المخطط المتوقع (يجب ألا تظهر صفوف MISSING)
  SELECT '01_preflight' AS sec, e.tbl||'.'||e.col AS item,
         CASE WHEN c.column_name IS NULL THEN 'MISSING' WHEN c.data_type <> e.typ THEN 'TYPE_MISMATCH actual='||c.data_type ELSE 'ok' END AS detail
    FROM expected e LEFT JOIN information_schema.columns c
      ON c.table_schema='public' AND c.table_name=e.tbl AND c.column_name=e.col
  UNION ALL
  -- 2) كائنات يستهدفها rollback/C1–C3 (يجب أن تكون present)
  SELECT '02_targets', t.item, CASE WHEN t.ok THEN 'present' ELSE 'MISSING' END FROM (VALUES
    ('fn admin_adjust_points(uuid,numeric,text,uuid,text,jsonb)', to_regprocedure('public.admin_adjust_points(uuid,numeric,text,uuid,text,jsonb)') IS NOT NULL),
    ('fn set_account_status(uuid,text,text)', to_regprocedure('public.set_account_status(uuid,text,text)') IS NOT NULL),
    ('fn approve_ai_employee_command(uuid,text)', to_regprocedure('public.approve_ai_employee_command(uuid,text)') IS NOT NULL),
    ('fn prepare_ai_employee_write(uuid)', to_regprocedure('public.prepare_ai_employee_write(uuid)') IS NOT NULL),
    ('fn is_super_admin()', to_regprocedure('public.is_super_admin()') IS NOT NULL),
    ('policy "Super admins can create activity"', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='activity_logs' AND policyname='Super admins can create activity')),
    ('table point_operations', to_regclass('public.point_operations') IS NOT NULL),
    ('table ai_employee_performance', to_regclass('public.ai_employee_performance') IS NOT NULL),
    ('table ai_reports', to_regclass('public.ai_reports') IS NOT NULL),
    ('table ai_tasks', to_regclass('public.ai_tasks') IS NOT NULL),
    ('role postgres', EXISTS (SELECT 1 FROM pg_roles WHERE rolname='postgres')),
    ('role service_role', EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role')),
    ('already_applied A: log_admin_activity', to_regprocedure('public.log_admin_activity(text,text,uuid,text,uuid,uuid,jsonb)') IS NOT NULL),
    ('already_applied B: request_points_adjustment', to_regprocedure('public.request_points_adjustment(uuid,text,numeric,text,uuid,uuid,jsonb)') IS NOT NULL)
  ) AS t(item, ok)
  UNION ALL
  -- 3) دالة الحماية الحالية لـ products/shops
  SELECT '03_guard_fn', p.proname, pg_get_functiondef(p.oid)
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='zahla_guard_sensitive_fields_v1'
  UNION ALL
  -- 4) الصلاحيات الافتراضية (مع المخطط)
  SELECT '04_default_acl', d.defaclrole::regrole::text||' | schema='||coalesce(d.defaclnamespace::regnamespace::text,'<global>')||' | type='||d.defaclobjtype::text, d.defaclacl::text
    FROM pg_default_acl d
  UNION ALL
  -- 5) أعمدة الجداول المعنية
  SELECT '05_columns', c.table_name, string_agg(c.column_name||':'||c.data_type||CASE WHEN c.is_nullable='NO' THEN ':NOT_NULL' ELSE '' END, ', ' ORDER BY c.ordinal_position)
    FROM information_schema.columns c
   WHERE c.table_schema='public' AND c.table_name IN ('ad_images','ad_videos','marketing_contents','admins','activity_logs','profiles','ai_employee_commands','point_operations')
   GROUP BY c.table_name
  UNION ALL
  -- 6) الفهارس
  SELECT '06_indexes', i.tablename||'.'||i.indexname, i.indexdef
    FROM pg_indexes i WHERE i.schemaname='public' AND i.tablename IN ('point_transactions','activity_logs','user_points','ai_employee_commands')
  UNION ALL
  -- 7) القيود (FK وغيرها) — مهمة لحذف cascade مع triggers الإلحاق فقط
  SELECT '07_constraints', cl.relname||'.'||co.conname, pg_get_constraintdef(co.oid)
    FROM pg_constraint co JOIN pg_class cl ON cl.oid=co.conrelid JOIN pg_namespace n ON n.oid=cl.relnamespace
   WHERE n.nspname='public' AND cl.relname IN ('activity_logs','point_transactions','user_points','ai_employee_commands')
  UNION ALL
  -- 8) الـ triggers الحالية
  SELECT '08_triggers', cl.relname||'.'||t.tgname, pg_get_triggerdef(t.oid)
    FROM pg_trigger t JOIN pg_class cl ON cl.oid=t.tgrelid JOIN pg_namespace n ON n.oid=cl.relnamespace
   WHERE n.nspname='public' AND NOT t.tgisinternal AND cl.relname IN ('activity_logs','point_transactions','user_points','ai_employee_commands','profiles','products','shops')
  UNION ALL
  -- 9) كل دوال public (الاسم + الوسائط + secdef + المالك + من يملك EXECUTE)
  SELECT '09_functions', p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',
         'secdef='||p.prosecdef||' | owner='||p.proowner::regrole::text||' | search_path='||coalesce((SELECT option_value FROM pg_options_to_table(p.proconfig) WHERE option_name='search_path'),'-')
         ||' | EXECUTE: '||coalesce((SELECT string_agg(CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END, ',' ORDER BY a.grantee)
                                      FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.privilege_type='EXECUTE'),'-')
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind='f'
  UNION ALL
  -- 10) توزيع الأدوار والحالات (أعداد فقط، بلا أي هوية)
  SELECT '10_profiles_counts', 'role='||coalesce(role,'<null>')||' | super='||coalesce(is_super_admin::text,'null')||' | status='||coalesce(account_status,'null'), count(*)::text
    FROM public.profiles GROUP BY role, is_super_admin, account_status
  UNION ALL
  SELECT '11_admins_count', 'rows', CASE WHEN to_regclass('public.admins') IS NULL THEN 'table missing' ELSE (xpath('/row/c/text()', query_to_xml('select count(*) as c from public.admins', false, true, '')))[1]::text END
  UNION ALL
  -- 12) نقاط: صفوف admin_adjustment القائمة والتكرارات المحتملة
  SELECT '12_points_state', 'admin_adjustment rows / with reference_id / duplicate reference_id',
         (SELECT count(*) FROM public.point_transactions WHERE reference_type='admin_adjustment')::text||' / '||
         (SELECT count(*) FROM public.point_transactions WHERE reference_type='admin_adjustment' AND reference_id IS NOT NULL)::text||' / '||
         (SELECT count(*) FROM (SELECT reference_id FROM public.point_transactions WHERE reference_type='admin_adjustment' AND reference_id IS NOT NULL GROUP BY reference_id HAVING count(*)>1) d)::text
  UNION ALL
  -- 13) سياسات activity_logs وadmins (للمقارنة بعد التطبيق)
  SELECT '13_policies', tablename||' · '||cmd||' · '||policyname, 'roles='||roles::text||' | permissive='||permissive||' | using='||coalesce(qual,'-')||' | check='||coalesce(with_check,'-')
    FROM pg_policies WHERE schemaname='public' AND tablename IN ('activity_logs','admins','point_operations')
  UNION ALL
  -- 14) الإصدار والإضافات
  SELECT '14_env', 'version', version()
  UNION ALL
  SELECT '14_env', 'extension '||extname, extversion FROM pg_extension WHERE extname IN ('pgcrypto','pg_cron','pg_net')
)
SELECT sec, item, detail FROM rows_out ORDER BY sec, item;

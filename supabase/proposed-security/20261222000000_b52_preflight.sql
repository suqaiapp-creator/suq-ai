-- B5.2 Preflight (v3) — قراءة فقط. نتيجة واحدة (check, status, detail). لا تُطبَّق المراحل قبل أن تكون كل الصفوف OK أو INFO.
with req(tbl, col, typ) as (values
 ('profiles','id','uuid'),('profiles','is_super_admin','boolean'),('profiles','account_status','text'),
 ('admins','id','uuid'),('admins','user_id','uuid'),('admins','department_id','uuid'),('admins','full_name','text'),('admins','title','text'),('admins','status','text'),('admins','permissions','jsonb'),
 ('departments','id','uuid'),('departments','name','text'),
 ('ai_employees','id','uuid'),('ai_employees','name','text'),('ai_employees','admin_id','uuid'),('ai_employees','status','text'),('ai_employees','department_id','uuid'),
 ('admin_points_permissions','admin_user_id','uuid'),('points_adjustment_requests','requester_id','uuid'),('points_adjustment_requests','status','text'),
 ('activity_logs','user_id','uuid'),('ai_employees','instructions','text'),('ai_employees','specialization','text'),('points_adjustment_requests','decided_by','uuid'),('points_adjustment_requests','decision_note','text'),('admin_points_permissions','note','text'),('admin_points_permissions','updated_by','uuid'),
 ('shops','owner_id','uuid'),('point_transactions','user_id','uuid'),('user_points','user_id','uuid'),('departments','status','text'),('departments','description','text'))
select 'column '||r.tbl||'.'||r.col s,
  case when c.column_name is null then 'FAIL' when c.data_type <> r.typ then 'FAIL' else 'OK' end st,
  coalesce(c.data_type,'مفقود')||' (المطلوب '||r.typ||')' d
from req r left join information_schema.columns c on c.table_schema='public' and c.table_name=r.tbl and c.column_name=r.col
union all
select 'function '||f, case when exists(select 1 from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=f) then 'OK' else 'FAIL' end, ''
from unnest(array['zahla_is_active_super_admin','zahla_is_active_staff_admin','zahla_audit_insert','set_admin_points_permissions','decide_points_adjustment']) f
union all
select 'new object exists: '||o, case when to_regclass('public.'||o) is null then 'OK' else 'FAIL' end, 'يجب ألا يوجد قبل المرحلة A'
from unnest(array['staff_permission_catalog','staff_roles','staff_role_permissions','staff_permission_overrides','staff_invitations']) o
union all
select 'auth.uid() موجودة', case when to_regprocedure('auth.uid()') is not null then 'OK' else 'FAIL' end, ''
union all
select 'admins.status قيمة: '||coalesce(status,'null'), case when status in ('active','suspended','archived','invited','inactive') then 'OK' else 'WARN' end, count(*)::text||' صف' from public.admins group by status
union all
select 'admins تكرار user_id', case when exists(select 1 from public.admins group by user_id having count(*)>1) then 'FAIL' else 'OK' end, ''
union all
select 'admins مرتبطة بسوبر أدمن', case when exists(select 1 from public.admins a join public.profiles p on p.id=a.user_id where p.is_super_admin) then 'FAIL' else 'OK' end, 'يجب ألا يكون السوبر أدمن في admins'
union all
select 'ai_employees.status قيمة: '||coalesce(status,'null'), case when status in ('active','inactive','suspended') then 'OK' else 'WARN' end, count(*)::text||' صف (staff_set_assistant يقبل active/inactive/suspended)' from public.ai_employees group by status
union all
select 'ai_employees بلا scope: عددها', 'INFO', count(*)::text||' — ستأخذ assistant_scope=staff (بلا صلاحيات تلقائية) حتى تعيّن senior صراحة' from public.ai_employees
union all
select 'auth.users.'||c, case when exists(select 1 from information_schema.columns where table_schema='auth' and table_name='users' and column_name=c) then 'OK' else 'FAIL' end, 'مطلوب لإثبات قبول الدعوة وربطها'
from unnest(array['id','email','created_at','email_confirmed_at','encrypted_password','banned_until','raw_app_meta_data','last_sign_in_at']) c
union all
select 'departments.status قيمة: '||coalesce(to_jsonb(d)->>'status','(لا عمود)'), case when coalesce(to_jsonb(d)->>'status','active') in ('active','archived') then 'OK' else 'FAIL' end, count(*)::text||' صف' from public.departments d group by 1,2
union all
select 'حارس طلبات النقاط zahla_points_request_guard', case when exists(select 1 from pg_trigger where tgrelid='public.points_adjustment_requests'::regclass and tgname='zahla_points_request_guard' and not tgisinternal) then 'OK' else 'FAIL' end, ''
union all
select 'إصدار PostgreSQL', 'INFO', current_setting('server_version')
union all
select 'triggers على auth.users: '||tgname, 'INFO', pg_get_triggerdef(oid) from pg_trigger where tgrelid='auth.users'::regclass and not tgisinternal
union all
select 'جداول admins/departments/ai_employees: صف', 'INFO', 'admins='||(select count(*) from public.admins)||' departments='||(select count(*) from public.departments)||' ai_employees='||(select count(*) from public.ai_employees)
union all
select 'policy write على admins: '||policyname, 'INFO', cmd||' | '||coalesce(qual,'-') from pg_policies where schemaname='public' and tablename in ('admins','departments','ai_employees') and cmd in ('INSERT','UPDATE','DELETE','ALL')
union all
select 'ai_employees قيود/تريغرات', 'INFO', tgname||' | '||pg_get_triggerdef(oid) from pg_trigger where tgrelid='public.ai_employees'::regclass and not tgisinternal
union all
select 'والم: هوية مؤكّدة', case when exists(select 1 from public.ai_employees e where e.id='0c8860cb-e186-45e9-b843-a408b51a9275' and e.name='والم' and e.status='active' and e.admin_id is null) then 'OK' else 'FAIL' end, coalesce((select 'level='||coalesce(to_jsonb(e)->>'level','-')||' status='||e.status from public.ai_employees e where e.id='0c8860cb-e186-45e9-b843-a408b51a9275'),'غير موجود بهذا الـ UUID')
union all
select 'تعارض أسماء: '||x, 'FAIL', 'موجود مسبقاً ولن يُستبدل' from (
  select 'table '||t x from unnest(array['staff_permission_catalog','staff_roles','staff_role_permissions','staff_permission_overrides','staff_permission_history','staff_invitations']) t where to_regclass('public.'||t) is not null
  union all select 'function '||p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname = any(array['staff_permission','staff_assert_direct','staff_my_permissions','staff_effective_permissions','staff_upsert_role','staff_set_role_status','staff_set_role_permission','staff_set_override','staff_assign_role','staff_update_profile','staff_set_status','staff_restore_overrides','staff_revoked_overrides','staff_activate','staff_upsert_department','staff_set_department_status','zahla_require_sa','zahla_reason','zahla_staff_mode','zahla_invite_proof','zahla_walm_id','zahla_ai_scope_guard','staff_set_assistant','staff_link_assistant','staff_unlink_assistant','staff_set_assistant_scope','zahla_staff_assistant_may_act','staff_invitation_begin','staff_invitation_complete','staff_invitation_fail','staff_invitation_mark_accepted','staff_invitation_cancel','staff_invitation_prepare_resend','staff_invitations_expire','staff_orphan_report'])
  union all select 'column admins.'||c from unnest(array['role_id','invited_at','activated_at','status_changed_at','status_changed_by']) c where exists(select 1 from information_schema.columns where table_schema='public' and table_name='admins' and column_name=c)
  union all select 'column ai_employees.'||c from unnest(array['assistant_scope','scope_set_by','scope_set_at']) c where exists(select 1 from information_schema.columns where table_schema='public' and table_name='ai_employees' and column_name=c)
  union all select 'constraint '||conname from pg_constraint where conname in ('b52_ai_employees_scope_chk','b52_departments_status_chk')
  union all select 'index '||indexname from pg_indexes where schemaname='public' and indexname in ('staff_roles_name_uq','staff_invitations_pending_email_uq','staff_invitations_auth_user_uq')
  union all select 'trigger '||tgname from pg_trigger where tgname='zahla_ai_scope_guard' and not tgisinternal
) q
union all
select 'admins CHECK: '||conname, case when pg_get_constraintdef(oid) ilike '%status%' and not (pg_get_constraintdef(oid) ilike '%invited%' and pg_get_constraintdef(oid) ilike '%archived%' and pg_get_constraintdef(oid) ilike '%suspended%' and pg_get_constraintdef(oid) ilike '%active%') then 'FAIL' else 'INFO' end, pg_get_constraintdef(oid) from pg_constraint where conrelid='public.admins'::regclass and contype='c'
order by 1;

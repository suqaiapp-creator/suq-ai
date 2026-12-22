-- B5.2-D (v3) قراءة فقط: تعريفات الدوال والقيود الحية اللازمة لربط المساعدين بصلاحيات موظفيهم دون كسر والم. نتيجة واحدة (kind, name, detail)
select 'function', p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',
       'owner='||pg_get_userbyid(p.proowner)||' secdef='||p.prosecdef||' config='||coalesce(p.proconfig::text,'-')||' acl='||coalesce(p.proacl::text,'default')||E'\n'||pg_get_functiondef(p.oid)
from pg_proc p
where p.pronamespace='public'::regnamespace and p.prokind='f'
  and p.proname not like 'staff\_%' and p.proname not in ('zahla_require_sa','zahla_reason','zahla_staff_mode','zahla_invite_proof','zahla_assistant_may_act','zahla_staff_assistant_may_act','zahla_walm_id','zahla_ai_scope_guard')
  and (p.proname in ('authorize_ai_employee_command','create_ai_employee_command','prepare_ai_employee_write','reserve_ai_employee_chat_request','complete_ai_employee_chat_request','save_ai_employee_turn',
                     'request_points_adjustment','decide_points_adjustment','cancel_points_adjustment_request','set_admin_points_permissions','zahla_points_request_guard','zahla_execute_points_adjustment','zahla_is_active_staff_admin','zahla_is_active_super_admin','is_super_admin')
       or p.prosrc ilike '%ai_employees%' or p.prosrc ilike '%public.admins%' or p.prosrc ilike '% admins %' or p.prosrc ilike '%admin_points_permissions%')
union all
select 'trigger', c.relname||'.'||t.tgname, pg_get_triggerdef(t.oid)
from pg_trigger t join pg_class c on c.oid=t.tgrelid
where not t.tgisinternal and (c.oid in ('public.admins'::regclass,'public.departments'::regclass,'public.ai_employees'::regclass,'public.points_adjustment_requests'::regclass,'public.admin_points_permissions'::regclass,'auth.users'::regclass))
union all
select 'policy', pol.tablename||'.'||pol.policyname, pol.cmd||' roles='||pol.roles::text||' using='||coalesce(pol.qual,'-')||' check='||coalesce(pol.with_check,'-')
from pg_policies pol where pol.schemaname='public' and pol.tablename in ('admins','departments','ai_employees','admin_points_permissions','points_adjustment_requests')
union all
select 'ai_employee', e.id::text, (to_jsonb(e) - 'instructions' - 'personality')::text||' instructions_len='||coalesce(length(e.instructions),0)
from public.ai_employees e
union all
select 'table_acl', c.relname, coalesce(c.relacl::text,'default') from pg_class c where c.relnamespace='public'::regnamespace and c.relname in ('admins','departments','ai_employees','admin_points_permissions','points_adjustment_requests')
union all
select 'constraint', c.conrelid::regclass::text||'.'||c.conname, pg_get_constraintdef(c.oid)
from pg_constraint c where c.conrelid in ('public.admins'::regclass,'public.departments'::regclass,'public.ai_employees'::regclass,'public.points_adjustment_requests'::regclass,'public.admin_points_permissions'::regclass)
union all
select 'column', table_name||'.'||column_name, data_type||' null='||is_nullable||' default='||coalesce(column_default,'-')
from information_schema.columns where table_schema='public' and table_name in ('admins','departments','ai_employees','admin_points_permissions','points_adjustment_requests')
union all
select 'auth_column', column_name, data_type from information_schema.columns where table_schema='auth' and table_name='users' and column_name in ('raw_app_meta_data','last_sign_in_at','email_confirmed_at','encrypted_password','banned_until','created_at')
union all
select 'walm_uuid_check', '0c8860cb-e186-45e9-b843-a408b51a9275', coalesce((select name||' level='||coalesce(to_jsonb(e)->>'level','-')||' status='||status||' admin_id='||coalesce(admin_id::text,'NULL') from public.ai_employees e where id='0c8860cb-e186-45e9-b843-a408b51a9275'),'غير موجود')
union all
select 'postgres_version', current_setting('server_version'), 'MAINTAIN يُفحص فقط على 17+'
order by 1, 2;

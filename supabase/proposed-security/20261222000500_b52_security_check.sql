-- B5.2 فحص أمني بعد التطبيق — قراءة فقط، نتيجة واحدة (check, status, detail). المطلوب: لا FAIL
with fn(sig, who) as (values
 ('staff_permission(text,text)','client'),('staff_assert_direct(text,text)','client'),('staff_my_permissions()','client'),('staff_effective_permissions(uuid)','client'),
 ('staff_upsert_role(uuid,text,text,text)','client'),('staff_set_role_status(uuid,text,text)','client'),('staff_set_role_permission(uuid,text,text,text,text)','client'),
 ('staff_set_override(uuid,text,text,text,text)','client'),('staff_assign_role(uuid,uuid,text)','client'),('staff_update_profile(uuid,uuid,text,text,text)','client'),
 ('staff_set_status(uuid,text,text)','client'),('staff_restore_overrides(uuid,text)','client'),('staff_activate(uuid,text)','client'),('staff_upsert_department(uuid,text,text,text)','client'),('staff_set_department_status(uuid,text,text)','client'),
 ('staff_set_assistant(uuid,text,text,text,text,uuid,text)','client'),('staff_link_assistant(uuid,uuid,text)','client'),('staff_unlink_assistant(uuid,text)','client'),
 ('staff_set_assistant_scope(uuid,text,text,text)','client'),('staff_invitation_cancel(uuid,text)','client'),('staff_invitation_prepare_resend(uuid)','client'),('staff_orphan_report()','client'),
 ('zahla_require_sa()','internal'),('zahla_reason(text)','internal'),('zahla_staff_mode(uuid,text,text)','internal'),('zahla_invite_proof(uuid,text)','internal'),('zahla_assistant_may_act(uuid,uuid,text,text)','internal'),('zahla_ai_scope_guard()','internal'),
 ('staff_invitation_begin(uuid,text,text,text,uuid,uuid)','internal'),('staff_invitation_complete(uuid,uuid)','internal'),('staff_invitation_fail(uuid)','internal'),
 ('staff_invitation_mark_accepted(uuid)','internal'),('staff_invitations_expire()','internal')),
newt(t) as (values ('staff_permission_catalog'),('staff_roles'),('staff_role_permissions'),('staff_permission_overrides'),('staff_permission_history'),('staff_invitations')),
legacy(t) as (values ('admins'),('departments'),('ai_employees'))
select 'function '||sig s,
  case when to_regprocedure('public.'||sig) is null then 'FAIL'
       when has_function_privilege('anon','public.'||sig,'EXECUTE') then 'FAIL'
       when who='internal' and has_function_privilege('authenticated','public.'||sig,'EXECUTE') then 'FAIL'
       when who='client' and not has_function_privilege('authenticated','public.'||sig,'EXECUTE') then 'FAIL'
       when exists(select 1 from pg_proc p, aclexplode(p.proacl) x where p.oid=to_regprocedure('public.'||sig) and x.grantee=0) then 'FAIL' else 'OK' end st,
  coalesce((select 'secdef='||p.prosecdef::text||' owner='||pg_get_userbyid(p.proowner)||' path='||coalesce(p.proconfig::text,'-') from pg_proc p where p.oid=to_regprocedure('public.'||sig)),'مفقودة') d
from fn
union all
select 'search_path فارغ: '||p.proname, case when not coalesce(p.proconfig,'{}'::text[]) @> array['search_path=""'] then 'FAIL' else 'OK' end, ''
from pg_proc p where p.pronamespace='public'::regnamespace and (p.proname like 'staff\_%' or p.proname like 'zahla\_staff%' or p.proname in ('zahla_require_sa','zahla_reason','zahla_assistant_may_act','zahla_invite_proof','zahla_ai_scope_guard'))
union all
select 'RLS '||t, case when (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) then 'OK' else 'FAIL' end, '' from newt
union all
select 'ACL مباشر '||c.relname||' → '||(case when x.grantee=0 then 'PUBLIC' else pg_get_userbyid(x.grantee) end)||' '||x.privilege_type,
  case when x.grantee=0 then 'FAIL' when pg_get_userbyid(x.grantee)='anon' then 'FAIL' when pg_get_userbyid(x.grantee)='authenticated' and x.privilege_type<>'SELECT' then 'FAIL' else 'OK' end,
  'يشمل MAINTAIN في PG17'
from pg_class c, aclexplode(c.relacl) x where c.relnamespace='public'::regnamespace and c.relname in (select t from newt)
union all
select 'امتياز فعلي (موروث) '||t||' '||ro||' '||p, case when has_table_privilege(ro,'public.'||t,p) then 'FAIL' else 'OK' end, 'يجب ألا يملكها'
from newt, unnest(array['anon','authenticated']) ro, unnest(array['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
union all
select 'anon select '||t, case when has_table_privilege('anon','public.'||t,'SELECT') then 'FAIL' else 'OK' end, '' from newt
union all
select 'منح عمودي '||c.relname||'.'||a.attname, 'FAIL', a.attacl::text from pg_attribute a join pg_class c on c.oid=a.attrelid
 where c.relnamespace='public'::regnamespace and c.relname in (select t from newt union select t from legacy) and a.attnum>0 and not a.attisdropped and a.attacl is not null
union all
select 'كتابة العميل على '||t||' ('||ro||' '||p||')', case when has_table_privilege(ro,'public.'||t,p) then 'INFO' else 'OK' end, 'INFO متوقعة قبل C1/C2؛ المطلوب OK بعد C1 لـ admins وdepartments (وبعد C2 لـ ai_employees)'
from legacy, unnest(array['anon','authenticated']) ro, unnest(array['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
union all
select 'ACL مباشر قديم '||c.relname||' → '||(case when x.grantee=0 then 'PUBLIC' else pg_get_userbyid(x.grantee) end)||' '||x.privilege_type, 'INFO', ''
from pg_class c, aclexplode(c.relacl) x where c.relnamespace='public'::regnamespace and c.relname in (select t from legacy) and (x.grantee=0 or pg_get_userbyid(x.grantee) in ('anon','authenticated'))
union all
select 'أدوار يرثها anon/authenticated', 'INFO', pg_get_userbyid(m.member)||' ← '||pg_get_userbyid(m.roleid) from pg_auth_members m where pg_get_userbyid(m.member) in ('anon','authenticated')
union all
select 'ACL افتراضي ('||pg_get_userbyid(d.defaclrole)||' '||d.defaclobjtype::text||')', 'INFO', d.defaclacl::text from pg_default_acl d where d.defaclnamespace in (0,'public'::regnamespace)
union all
select 'مخطط zahla_rollback غير مكشوف', case when to_regnamespace('zahla_rollback') is null then 'OK' when has_schema_privilege('anon','zahla_rollback','USAGE') or has_schema_privilege('authenticated','zahla_rollback','USAGE') then 'FAIL' else 'OK' end, ''
union all
select 'كتالوج: عدد active/planned', 'INFO', (select count(*) filter (where status='active') from public.staff_permission_catalog)||' / '||(select count(*) filter (where status='planned') from public.staff_permission_catalog)
union all
select 'كتالوج: صلاحية غير sa_only مفعّلة بلا حاجز', case when exists(select 1 from public.staff_permission_catalog where status='active' and not sa_only and external_source is null) then 'FAIL' else 'OK' end, 'لا تُرقّى صلاحية إلا بترحيل مستقل بعد ربط حاجزها'
union all
select 'كتالوج: approval_path على planned/غير مدعوم', case when exists(select 1 from public.staff_permission_catalog where approval_path and status='active' and external_source is null) then 'FAIL' else 'OK' end, ''
union all
select 'saOnly/external/planned لا تظهر في أدوار/تخصيصات', case when exists(select 1 from public.staff_role_permissions rp join public.staff_permission_catalog c using (perm_key,action) where c.sa_only or c.external_source is not null or c.status<>'active')
   or exists(select 1 from public.staff_permission_overrides o join public.staff_permission_catalog c using (perm_key,action) where o.mode<>'denied' and (c.sa_only or c.external_source is not null or c.status<>'active')) then 'FAIL' else 'OK' end, ''
union all
select 'approval بلا مسار', case when exists(select 1 from public.staff_role_permissions rp join public.staff_permission_catalog c using (perm_key,action) where rp.mode='approval' and (not c.approval_path or rp.action='approve'))
   or exists(select 1 from public.staff_permission_overrides o join public.staff_permission_catalog c using (perm_key,action) where o.mode='approval' and (not c.approval_path or o.action='approve')) then 'FAIL' else 'OK' end, ''
union all
select 'senior مرتبط بموظف', case when exists(select 1 from public.ai_employees where assistant_scope='senior' and admin_id is not null) then 'FAIL' else 'OK' end, ''
union all
select 'senior بلا تعيين موثّق', case when exists(select 1 from public.ai_employees where assistant_scope='senior' and (scope_set_by is null or scope_set_at is null)) then 'FAIL' else 'OK' end, 'يجب أن يمر عبر staff_set_assistant_scope'
union all
select 'مساعد senior: عدد', 'INFO', count(*)::text from public.ai_employees where assistant_scope='senior'
union all
select 'حارس نطاق المساعد', case when exists(select 1 from pg_trigger where tgrelid='public.ai_employees'::regclass and tgname='zahla_ai_scope_guard') then 'OK' else 'FAIL' end, ''
union all
select 'موظف active بلا حساب نشط/ليس admins نشطاً', case when exists(select 1 from public.admins a left join public.profiles p on p.id=a.user_id where a.status='active' and (p.id is null or p.account_status<>'active')) then 'WARN' else 'OK' end, ''
union all
select 'سوبر أدمن داخل admins', case when exists(select 1 from public.admins a join public.profiles p on p.id=a.user_id where p.is_super_admin) then 'FAIL' else 'OK' end, ''
union all
select 'موظف active بدون دعوة activated (غير موثّق عبر مسار الدعوات)', 'INFO', count(*)::text from public.admins a where a.status='active' and not exists(select 1 from public.staff_invitations i where i.admin_id=a.id and i.status='activated')
union all
select 'صلاحيات نقاط لموظف غير نشط', case when exists(select 1 from public.admin_points_permissions p where (p.add_mode<>'denied' or p.deduct_mode<>'denied') and not public.zahla_is_active_staff_admin(p.admin_user_id) and not public.zahla_is_active_super_admin(p.admin_user_id)) then 'FAIL' else 'OK' end, ''
union all
select 'تخصيصات فعّالة لموظف غير نشط', case when exists(select 1 from public.staff_permission_overrides o join public.admins a on a.id=o.admin_id where o.revoked_at is null and a.status<>'active') then 'FAIL' else 'OK' end, ''
union all
select 'طلبات نقاط معلقة لموظف غير نشط', case when exists(select 1 from public.points_adjustment_requests r where r.status='pending' and r.expires_at>now() and exists(select 1 from public.admins a where a.user_id=r.requester_id and a.status in ('suspended','archived'))) then 'WARN' else 'OK' end, ''
order by 2 desc, 1;

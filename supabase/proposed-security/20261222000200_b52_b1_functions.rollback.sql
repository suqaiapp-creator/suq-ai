-- Rollback B1 (v3): يحذف دوال B1 فقط (لا بيانات، لا استعادة صلاحيات). شغّله بعد Rollback B2.
BEGIN;
DROP FUNCTION IF EXISTS public.staff_set_department_status(uuid,text,text), public.staff_upsert_department(uuid,text,text,text), public.staff_activate(uuid,text),
 public.staff_revoked_overrides(uuid), public.staff_restore_overrides(uuid,jsonb,text), public.staff_set_status(uuid,text,text), public.staff_update_profile(uuid,uuid,text,text,text),
 public.staff_assign_role(uuid,uuid,text), public.staff_set_override(uuid,text,text,text,text), public.staff_set_role_permission(uuid,text,text,text,text), public.staff_set_role_status(uuid,text,text),
 public.staff_upsert_role(uuid,text,text,text), public.staff_effective_permissions(uuid), public.staff_my_permissions(), public.staff_assert_direct(text,text), public.staff_permission(text,text),
 public.zahla_invite_proof(uuid,text,uuid), public.zahla_staff_mode(uuid,text,text), public.zahla_walm_id(), public.zahla_reason(text), public.zahla_require_sa();
COMMIT;

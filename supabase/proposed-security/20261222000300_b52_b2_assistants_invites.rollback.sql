-- Rollback B2 (v3): يحذف دوال B2 فقط (لا بيانات، لا استعادة صلاحيات). شغّله أولاً. تسميات النطاق المحفوظة تبقى في ai_employees حتى Rollback A (الذي يحفظ لقطتها)
BEGIN;
DROP FUNCTION IF EXISTS public.staff_orphan_report(), public.staff_invitations_expire(), public.staff_invitation_prepare_resend(uuid), public.staff_invitation_cancel(uuid,text),
 public.staff_invitation_mark_accepted(uuid), public.staff_invitation_fail(uuid), public.staff_invitation_complete(uuid,uuid), public.staff_invitation_begin(uuid,text,text,text,uuid,uuid),
 public.zahla_staff_assistant_may_act(uuid,uuid,text,text), public.staff_set_assistant_scope(uuid,text,text,text), public.staff_unlink_assistant(uuid,text),
 public.staff_link_assistant(uuid,uuid,text), public.staff_set_assistant(uuid,text,text,text,text,uuid,text);
COMMIT;

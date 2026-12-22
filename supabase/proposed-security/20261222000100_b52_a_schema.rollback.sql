-- Rollback A (v3) — غير مدمّر للبيانات. شغّله بعد Rollback B2 ثم B1.
-- ما يفعله: ينقل جداول B5.2 بما فيها من بيانات إلى مخطط zahla_rollback غير المكشوف للعميل (بأسماء مؤرّخة) ويفكّ ارتباطاتها بجداول public،
-- يحفظ لقطة لقيم الأعمدة المضافة قبل حذفها، ثم يحذف الحارس والقيود والأعمدة التي أضافتها A فقط.
-- حدود الاسترجاع (صريحة): (1) لا يُعيد أي صلاحية أو حالة تغيّرت بعد A: لا يستعيد صلاحيات نقاط مسحوبة، ولا طلبات أُلغيت، ولا حالات موظفين (invited/archived/suspended) ولا سجلات التدقيق.
-- (2) لا يمنح شيئاً لأحد. (3) الجداول المنقولة لا تُحذف تلقائياً (لا فقد بيانات)؛ حذفها قرار يدوي لاحق. (4) أعمدة departments.status/description كانت موجودة قبل A ولا تُمسّ.
BEGIN;
DO $chk$ BEGIN
  IF to_regclass('public.staff_roles') IS NULL THEN RAISE EXCEPTION 'Rollback A: لا شيء لإرجاعه'; END IF;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('zahla_staff_mode','staff_set_status','staff_invitation_begin')) THEN RAISE EXCEPTION 'Rollback A: شغّل Rollback B2 وB1 أولاً'; END IF;
END $chk$;
CREATE SCHEMA IF NOT EXISTS zahla_rollback;
REVOKE ALL ON SCHEMA zahla_rollback FROM PUBLIC, anon, authenticated;
DO $b$ DECLARE ts text := to_char(now(),'YYYYMMDD_HH24MISS'); t text; moved text[] := '{}'; r record; BEGIN
  EXECUTE format('CREATE TABLE zahla_rollback.%I AS SELECT id, user_id, role_id, invited_at, activated_at, status_changed_at, status_changed_by FROM public.admins', 'b52_admins_cols_'||ts);
  EXECUTE format('CREATE TABLE zahla_rollback.%I AS SELECT id, name, assistant_scope, scope_set_by, scope_set_at, admin_id FROM public.ai_employees', 'b52_ai_scope_'||ts);
  FOREACH t IN ARRAY ARRAY['staff_invitations','staff_permission_history','staff_permission_overrides','staff_role_permissions','staff_roles','staff_permission_catalog'] LOOP
    EXECUTE format('ALTER TABLE public.%I SET SCHEMA zahla_rollback', t);
    EXECUTE format('ALTER TABLE zahla_rollback.%I RENAME TO %I', t, t||'_'||ts);
    moved := moved || (t||'_'||ts);
  END LOOP;
  -- فكّ مفاتيح FK من الجداول المنقولة إلى جداول public (admins...) حتى لا تمنع حذف/تعديل موظفين لاحقاً
  FOR r IN SELECT c.conrelid::regclass AS tbl, c.conname FROM pg_constraint c JOIN pg_class k ON k.oid = c.confrelid
           WHERE c.contype = 'f' AND c.conrelid::regclass::text = ANY (SELECT format('zahla_rollback.%I', m) FROM unnest(moved) m) AND k.relnamespace = 'public'::regnamespace LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;
END $b$;
DROP TRIGGER IF EXISTS zahla_ai_scope_guard ON public.ai_employees;
DROP FUNCTION IF EXISTS public.zahla_ai_scope_guard();
ALTER TABLE public.ai_employees DROP CONSTRAINT IF EXISTS b52_ai_employees_scope_chk;
ALTER TABLE public.ai_employees DROP COLUMN IF EXISTS assistant_scope, DROP COLUMN IF EXISTS scope_set_by, DROP COLUMN IF EXISTS scope_set_at;
ALTER TABLE public.departments DROP CONSTRAINT IF EXISTS b52_departments_status_chk;
ALTER TABLE public.admins DROP COLUMN IF EXISTS role_id, DROP COLUMN IF EXISTS invited_at, DROP COLUMN IF EXISTS activated_at, DROP COLUMN IF EXISTS status_changed_at, DROP COLUMN IF EXISTS status_changed_by;
COMMIT;

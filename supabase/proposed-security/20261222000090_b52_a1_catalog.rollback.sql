-- Rollback A1 فقط (حين نُفّذت A1 ولم تُنفَّذ A2): يحذف جدول الكتالوج الثابت. يرفض إن وُجدت A2 (استخدم Rollback A الكامل) أو إن عُدّل الكتالوج عمّا زُرع.
BEGIN;
DO $x$ BEGIN
  IF to_regclass('public.staff_permission_catalog') IS NULL THEN RAISE EXCEPTION 'Rollback A1: لا شيء لإرجاعه'; END IF;
  IF to_regclass('public.staff_roles') IS NOT NULL THEN RAISE EXCEPTION 'Rollback A1: A2 منفّذة؛ استخدم Rollback A الكامل بعد B2/B1'; END IF;
  IF (SELECT count(*) FROM public.staff_permission_catalog) <> 44 THEN RAISE EXCEPTION 'Rollback A1: الكتالوج لا يطابق المزروع (عدّلته جهة أخرى)؛ لم يُحذف شيء'; END IF;
  DROP TABLE public.staff_permission_catalog;
END $x$;
COMMIT;

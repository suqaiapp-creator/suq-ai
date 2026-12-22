-- حذف جداول Migration B بشرط أن تكون فارغة تماماً. يرفض (ولا يحذف شيئاً) إن وُجد أي صف.
BEGIN;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.points_adjustment_requests) > 0 THEN
    RAISE EXCEPTION 'points_adjustment_requests تحتوي بيانات: ممنوع الحذف';
  END IF;
  IF (SELECT count(*) FROM public.admin_points_permissions) > 0 THEN
    RAISE EXCEPTION 'admin_points_permissions تحتوي بيانات: ممنوع الحذف';
  END IF;
END $$;
DROP TABLE public.points_adjustment_requests;
DROP TABLE public.admin_points_permissions;
DROP FUNCTION IF EXISTS public.zahla_points_request_guard();
DROP INDEX IF EXISTS public.point_tx_admin_adjustment_ref_uq;
COMMIT;

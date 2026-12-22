-- ROLLBACK لـ Security Migration B — غير مُدمِّر.
-- يوقف الميزة (يسقط الدوال) ويزيل trigger الدفتر، لكنه يُبقي الجداول وبياناتها كاملة:
--   admin_points_permissions, points_adjustment_requests, الفهرس الفريد، وحارس جدول الطلبات.
-- أي طلبات pending تبقى pending (لا تُنفَّذ) إلى أن تُعاد الميزة. سجلات point_transactions لا تُمس.
-- لحذف الجداول الفارغة فقط (قبل أي استخدام): استعمل 20261219000200_security_b_points_permissions.purge-empty-only.sql
BEGIN;
DROP FUNCTION IF EXISTS public.request_points_adjustment(uuid,text,numeric,text,uuid,uuid,jsonb);
DROP FUNCTION IF EXISTS public.decide_points_adjustment(uuid,text,text);
DROP FUNCTION IF EXISTS public.cancel_points_adjustment_request(uuid);
DROP FUNCTION IF EXISTS public.set_admin_points_permissions(uuid,text,text,numeric,numeric,numeric,numeric,boolean,text);
DROP FUNCTION IF EXISTS public.zahla_execute_points_adjustment(uuid,uuid);
DROP FUNCTION IF EXISTS public.zahla_points_fail(uuid,uuid,text,jsonb);
DROP FUNCTION IF EXISTS public.zahla_is_active_staff_admin(uuid);
DROP TRIGGER IF EXISTS zahla_point_transactions_append_only ON public.point_transactions;
DROP TRIGGER IF EXISTS zahla_point_transactions_no_truncate ON public.point_transactions;
COMMIT;

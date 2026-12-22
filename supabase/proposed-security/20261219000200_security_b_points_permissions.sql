-- ZAHLA Security Migration B — نظام صلاحيات النقاط (استبدال مسار admin_adjust_points بدوال v2)
-- الحالة: مقترح محلي فقط. يتطلب تطبيق Migration A أولاً. لا يُنفَّذ على Supabase قبل موافقة منفصلة، وأولاً على zahla-test.
-- لا يغيّر أسعار العمليات ولا الأرصدة الحالية ولا المكافآت ولا الاسترجاع. الدالة القديمة تبقى حتى Migration C.
-- rollback غير مُدمِّر: 20261219000200_security_b_points_permissions.rollback.sql (لا يحذف جداول الطلبات/الصلاحيات ولا سجلات النقاط).
BEGIN;

DO $pre$
DECLARE r record; missing text := '';
BEGIN
  IF to_regprocedure('public.zahla_audit_insert(uuid,text,text,uuid,text,uuid,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'migration B يتطلب تطبيق A أولاً';
  END IF;
  IF to_regclass('public.admins') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='admins' AND column_name='user_id')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='admins' AND column_name='status') THEN
    RAISE EXCEPTION 'migration B يتطلب جدول admins بعمودي user_id وstatus (يُعرَّف به الموظف الإداري الفعلي)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='admins' AND column_name='user_id' AND data_type='uuid')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='admins' AND column_name='status' AND data_type IN ('text','character varying','USER-DEFINED')) THEN
    RAISE EXCEPTION 'migration B: admins.user_id يجب أن يكون uuid وadmins.status نصاً (text/varchar/enum)';
  END IF;
  -- الدفتر سيصبح إلحاقياً: لا يجوز أن توجد دالة تعدّل/تحذف point_transactions (تُسرد بالاسم وتوقف التطبيق قبل أي تغيير)
  SELECT string_agg(p.proname, ', ') INTO missing FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT LIKE 'zahla\_%'
     AND p.prosrc ~* '(update\s+(only\s+)?(public\.)?point_transactions|delete\s+from\s+(only\s+)?(public\.)?point_transactions|truncate\s+(table\s+)?(public\.)?point_transactions)';
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'migration B: دوال تعدّل/تحذف point_transactions ويجب مراجعتها أولاً: %', missing; END IF;
  missing := '';
  FOR r IN SELECT * FROM (VALUES
    ('user_points','user_id','uuid'),('user_points','balance','numeric'),('user_points','total_earned','numeric'),
    ('user_points','total_spent','numeric'),('user_points','updated_at','timestamp with time zone'),
    ('point_transactions','id','uuid'),('point_transactions','user_id','uuid'),('point_transactions','shop_id','uuid'),
    ('point_transactions','type','text'),('point_transactions','amount','numeric'),
    ('point_transactions','balance_before','numeric'),('point_transactions','balance_after','numeric'),
    ('point_transactions','operation','text'),('point_transactions','description','text'),
    ('point_transactions','reference_type','text'),('point_transactions','reference_id','uuid'),
    ('point_transactions','provider','text'),('point_transactions','payment_status','text'),
    ('point_transactions','metadata','jsonb'),
    ('shops','id','uuid'),('shops','owner_id','uuid')
  ) AS t(tbl,col,typ)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema='public' AND table_name=r.tbl AND column_name=r.col AND data_type=r.typ) THEN
      missing := missing || format(' %s.%s(%s)', r.tbl, r.col, r.typ);
    END IF;
  END LOOP;
  IF missing <> '' THEN RAISE EXCEPTION 'migration B preflight: أعمدة/أنواع مفقودة أو مختلفة:%', missing; END IF;
  IF EXISTS (SELECT 1 FROM public.point_transactions WHERE reference_type='admin_adjustment' AND reference_id IS NOT NULL
             GROUP BY reference_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'migration B preflight: تكرار reference_id لعمليات admin_adjustment';
  END IF;
END $pre$;

-- ───────── 1) الجداول ─────────
CREATE TABLE IF NOT EXISTS public.admin_points_permissions (
  admin_user_id     uuid PRIMARY KEY,
  add_mode          text NOT NULL DEFAULT 'denied' CHECK (add_mode    IN ('denied','approval','direct')),
  deduct_mode       text NOT NULL DEFAULT 'denied' CHECK (deduct_mode IN ('denied','approval','direct')),
  add_per_op_cap    numeric CHECK (add_per_op_cap    IS NULL OR add_per_op_cap    > 0),
  add_daily_cap     numeric CHECK (add_daily_cap     IS NULL OR add_daily_cap     > 0),
  deduct_per_op_cap numeric CHECK (deduct_per_op_cap IS NULL OR deduct_per_op_cap > 0),
  deduct_daily_cap  numeric CHECK (deduct_daily_cap  IS NULL OR deduct_daily_cap  > 0),
  can_self_adjust   boolean NOT NULL DEFAULT false,
  note              text,
  updated_by        uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.points_adjustment_requests (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id        uuid NOT NULL,
  idempotency_key     uuid NOT NULL,
  request_fingerprint text NOT NULL,
  target_user_id      uuid NOT NULL,
  shop_id             uuid,
  direction           text NOT NULL CHECK (direction IN ('add','deduct')),
  amount              numeric NOT NULL CHECK (amount > 0 AND amount <= 1000000000),
  reason              text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  metadata            jsonb NOT NULL DEFAULT '{}'::jsonb,
  mode_at_request     text NOT NULL CHECK (mode_at_request IN ('super_admin','direct','approval')),
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','executed','rejected','cancelled','expired','failed')),
  decided_by          uuid,
  decided_at          timestamptz,
  decision_note       text,
  failure_code        text,
  transaction_id      uuid,
  executed_at         timestamptz,
  expires_at          timestamptz NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT points_adjustment_requests_idem_uq UNIQUE (requester_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS points_adj_req_pending_idx ON public.points_adjustment_requests (expires_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS points_adj_req_daily_idx   ON public.points_adjustment_requests (requester_id, direction, executed_at) WHERE status = 'executed';
CREATE INDEX IF NOT EXISTS points_adj_req_target_idx  ON public.points_adjustment_requests (target_user_id, created_at DESC);

-- الدفتر: مرجع فريد لعمليات admin_adjustment (الصفوف القديمة reference_id=NULL غير متأثرة)
CREATE UNIQUE INDEX IF NOT EXISTS point_tx_admin_adjustment_ref_uq
  ON public.point_transactions (reference_id) WHERE reference_type = 'admin_adjustment' AND reference_id IS NOT NULL;

ALTER TABLE public.admin_points_permissions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.points_adjustment_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS app_select ON public.admin_points_permissions;
CREATE POLICY app_select ON public.admin_points_permissions FOR SELECT TO authenticated
  USING (admin_user_id = (SELECT auth.uid()) OR public.is_super_admin());
DROP POLICY IF EXISTS pa_req_select ON public.points_adjustment_requests;
CREATE POLICY pa_req_select ON public.points_adjustment_requests FOR SELECT TO authenticated
  USING (requester_id = (SELECT auth.uid()) OR public.is_super_admin());

REVOKE ALL ON public.admin_points_permissions, public.points_adjustment_requests FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.admin_points_permissions, public.points_adjustment_requests TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_points_permissions TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.points_adjustment_requests TO service_role;

-- حارس جدول الطلبات: حقول ثابتة + انتقالات حالة صحيحة + لا حذف
CREATE OR REPLACE FUNCTION public.zahla_points_request_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'سجل طلبات النقاط للإلحاق فقط' USING ERRCODE = '42501'; END IF;
  IF NEW.requester_id IS DISTINCT FROM OLD.requester_id OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
     OR NEW.request_fingerprint IS DISTINCT FROM OLD.request_fingerprint OR NEW.target_user_id IS DISTINCT FROM OLD.target_user_id
     OR NEW.shop_id IS DISTINCT FROM OLD.shop_id OR NEW.direction IS DISTINCT FROM OLD.direction
     OR NEW.amount IS DISTINCT FROM OLD.amount OR NEW.reason IS DISTINCT FROM OLD.reason
     OR NEW.metadata IS DISTINCT FROM OLD.metadata OR NEW.mode_at_request IS DISTINCT FROM OLD.mode_at_request
     OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION 'حقول الطلب غير قابلة للتعديل' USING ERRCODE = '42501';
  END IF;
  IF OLD.status <> 'pending' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'الطلب في حالة نهائية' USING ERRCODE = '42501';
  END IF;
  IF OLD.status <> 'pending' AND (NEW.transaction_id IS DISTINCT FROM OLD.transaction_id OR NEW.decided_by IS DISTINCT FROM OLD.decided_by) THEN
    RAISE EXCEPTION 'الطلب في حالة نهائية' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.zahla_points_request_guard() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS zahla_points_request_guard ON public.points_adjustment_requests;
CREATE TRIGGER zahla_points_request_guard BEFORE UPDATE OR DELETE ON public.points_adjustment_requests
  FOR EACH ROW EXECUTE FUNCTION public.zahla_points_request_guard();

-- الموظف الإداري الفعلي = حساب نشط + صف في admins بحالة active (وليس Super Admin). بلا صف => لا صلاحيات نقاط مفوضة إطلاقاً.
CREATE OR REPLACE FUNCTION public.zahla_is_active_staff_admin(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id = p_user_id AND pr.account_status = 'active')
     AND EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = p_user_id AND a.status = 'active')
$$;
REVOKE ALL ON FUNCTION public.zahla_is_active_staff_admin(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zahla_is_active_staff_admin(uuid) TO service_role;

-- الدفتر إلحاقي فقط (الدوال الحالية charge/refund/claim تُدرج فقط؛ تم التحقق من نصوصها)
DROP TRIGGER IF EXISTS zahla_point_transactions_append_only ON public.point_transactions;
CREATE TRIGGER zahla_point_transactions_append_only BEFORE UPDATE OR DELETE ON public.point_transactions
  FOR EACH ROW EXECUTE FUNCTION public.zahla_block_mutation('ledger');
DROP TRIGGER IF EXISTS zahla_point_transactions_no_truncate ON public.point_transactions;
CREATE TRIGGER zahla_point_transactions_no_truncate BEFORE TRUNCATE ON public.point_transactions
  FOR EACH STATEMENT EXECUTE FUNCTION public.zahla_block_mutation();

-- ───────── 2) دوال داخلية ─────────
CREATE OR REPLACE FUNCTION public.zahla_points_fail(p_request_id uuid, p_actor uuid, p_code text, p_detail jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE r public.points_adjustment_requests%ROWTYPE;
BEGIN
  UPDATE public.points_adjustment_requests
     SET status = 'failed', failure_code = p_code, decided_by = p_actor, decided_at = now()
   WHERE id = p_request_id AND status = 'pending' RETURNING * INTO r;
  PERFORM public.zahla_audit_insert(p_actor, 'points_adjustment_failed', 'points_adjustment_request', p_request_id,
    'فشل تنفيذ تعديل النقاط: ' || p_code, NULL,
    jsonb_build_object('request_id', p_request_id, 'code', p_code, 'detail', coalesce(p_detail,'{}'::jsonb)));
  RETURN jsonb_build_object('ok', false, 'code', p_code, 'request_id', p_request_id, 'status', 'failed');
END $$;

CREATE OR REPLACE FUNCTION public.zahla_execute_points_adjustment(p_request_id uuid, p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  r public.points_adjustment_requests%ROWTYPE;
  perm public.admin_points_permissions%ROWTYPE;
  v_super boolean; v_mode text; v_opcap numeric; v_dcap numeric; v_day_start timestamptz; v_used numeric;
  v_balance numeric; v_new numeric; v_tx uuid; v_meta jsonb; v_self boolean; v_has boolean;
BEGIN
  -- دالة داخلية: لا تُستدعى إلا من دوال هذا الملف (EXECUTE ممنوح للمالك فقط). وهوية المنفّذ يجب أن تطابق جلسة المستدعي الفعلية.
  IF auth.uid() IS NULL OR p_actor IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'هوية المنفّذ لا تطابق الجلسة الحالية';
  END IF;
  SELECT * INTO r FROM public.points_adjustment_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الطلب غير موجود'; END IF;
  IF r.status <> 'pending' THEN RETURN jsonb_build_object('ok', false, 'code', 'not_pending', 'request_id', r.id, 'status', r.status); END IF;

  -- انتهاء الصلاحية يُفحص هنا (لا يعتمد على المستدعي)
  IF r.expires_at <= now() THEN
    UPDATE public.points_adjustment_requests SET status = 'expired', decided_by = p_actor, decided_at = now() WHERE id = r.id;
    PERFORM public.zahla_audit_insert(p_actor, 'points_adjustment_expired', 'points_adjustment_request', r.id, 'انتهت صلاحية الطلب', r.shop_id,
      jsonb_build_object('request_id', r.id, 'requester_id', r.requester_id));
    RETURN jsonb_build_object('ok', false, 'code', 'expired', 'status', 'expired', 'request_id', r.id);
  END IF;
  -- هوية المعتمد: طلب الموافقة لا ينفَّذ إلا بمعتمد Super Admin نشط غير صاحب الطلب؛ وغيره لا ينفَّذ إلا من صاحبه
  IF r.mode_at_request = 'approval' THEN
    IF p_actor = r.requester_id THEN RETURN jsonb_build_object('ok', false, 'code', 'self_approval_forbidden', 'request_id', r.id, 'status', r.status); END IF;
    IF NOT public.zahla_is_active_super_admin(p_actor) THEN RAISE EXCEPTION 'المعتمد يجب أن يكون Super Admin نشطاً'; END IF;
  ELSIF p_actor <> r.requester_id THEN
    RAISE EXCEPTION 'هذا الطلب ينفَّذ من صاحبه فقط';
  END IF;

  -- إعادة فحص الصلاحيات وقت التنفيذ (وليس وقت الإنشاء فقط)
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = r.requester_id AND account_status = 'active') THEN
    RETURN public.zahla_points_fail(r.id, p_actor, 'requester_inactive');
  END IF;
  v_super := public.zahla_is_active_super_admin(r.requester_id);
  SELECT * INTO perm FROM public.admin_points_permissions WHERE admin_user_id = r.requester_id FOR SHARE;
  v_has := FOUND;
  IF NOT v_super AND NOT public.zahla_is_active_staff_admin(r.requester_id) THEN
    RETURN public.zahla_points_fail(r.id, p_actor, 'staff_admin_inactive');
  END IF;
  IF NOT v_super THEN
    v_mode := CASE WHEN NOT v_has THEN 'denied' WHEN r.direction = 'add' THEN perm.add_mode ELSE perm.deduct_mode END;
    IF v_mode = 'denied' THEN RETURN public.zahla_points_fail(r.id, p_actor, 'permission_revoked'); END IF;
  END IF;
  v_opcap := CASE WHEN NOT v_has THEN NULL WHEN r.direction = 'add' THEN perm.add_per_op_cap ELSE perm.deduct_per_op_cap END;
  v_dcap  := CASE WHEN NOT v_has THEN NULL WHEN r.direction = 'add' THEN perm.add_daily_cap  ELSE perm.deduct_daily_cap  END;
  v_self := (r.target_user_id = r.requester_id);
  IF v_self AND NOT v_super AND NOT coalesce(perm.can_self_adjust, false) THEN
    RETURN public.zahla_points_fail(r.id, p_actor, 'self_adjust_forbidden');
  END IF;
  IF v_opcap IS NOT NULL AND r.amount > v_opcap THEN
    RETURN public.zahla_points_fail(r.id, p_actor, 'per_op_cap_exceeded', jsonb_build_object('cap', v_opcap));
  END IF;

  -- السقف اليومي: قفل استشاري لكل (منفّذ، اتجاه) لتسلسل الطلبات المتزامنة، واليوم بتوقيت دبي
  PERFORM pg_advisory_xact_lock(hashtextextended('zahla_points_daily:' || r.requester_id::text || ':' || r.direction, 0));
  IF v_dcap IS NOT NULL THEN
    v_day_start := date_trunc('day', now() AT TIME ZONE 'Asia/Dubai') AT TIME ZONE 'Asia/Dubai';
    SELECT coalesce(sum(amount), 0) INTO v_used FROM public.points_adjustment_requests
     WHERE requester_id = r.requester_id AND direction = r.direction AND status = 'executed' AND executed_at >= v_day_start;
    IF v_used + r.amount > v_dcap THEN
      RETURN public.zahla_points_fail(r.id, p_actor, 'daily_cap_exceeded', jsonb_build_object('cap', v_dcap, 'used_today', v_used));
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = r.target_user_id AND account_status = 'active') THEN
    RETURN public.zahla_points_fail(r.id, p_actor, 'target_invalid');
  END IF;
  IF r.shop_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.shops WHERE id = r.shop_id AND owner_id = r.target_user_id) THEN
    RETURN public.zahla_points_fail(r.id, p_actor, 'shop_mismatch');
  END IF;

  INSERT INTO public.user_points(user_id, balance, total_earned, total_spent) VALUES (r.target_user_id, 0, 0, 0) ON CONFLICT (user_id) DO NOTHING;
  SELECT balance INTO v_balance FROM public.user_points WHERE user_id = r.target_user_id FOR UPDATE;
  IF r.direction = 'deduct' AND v_balance < r.amount THEN
    RETURN public.zahla_points_fail(r.id, p_actor, 'insufficient_balance', jsonb_build_object('balance', v_balance));
  END IF;
  v_new := CASE WHEN r.direction = 'add' THEN v_balance + r.amount ELSE v_balance - r.amount END;
  UPDATE public.user_points
     SET balance = v_new,
         total_earned = CASE WHEN r.direction = 'add' THEN total_earned + r.amount ELSE total_earned END,
         total_spent  = CASE WHEN r.direction = 'deduct' THEN total_spent + r.amount ELSE total_spent END,
         updated_at = now()
   WHERE user_id = r.target_user_id;

  v_meta := r.metadata || jsonb_build_object(
    'source','admin_points_v2','action',CASE WHEN r.direction='add' THEN 'add' ELSE 'subtract' END,
    'admin_id', r.requester_id, 'approved_by', CASE WHEN p_actor <> r.requester_id THEN p_actor ELSE NULL END,
    'request_id', r.id, 'mode', r.mode_at_request, 'amount', r.amount,
    'balance_before', v_balance, 'balance_after', v_new, 'self_adjustment', v_self);
  INSERT INTO public.point_transactions(user_id, shop_id, type, amount, balance_before, balance_after, operation, description,
                                         reference_type, reference_id, provider, payment_status, metadata)
  VALUES (r.target_user_id, r.shop_id, CASE WHEN r.direction='add' THEN 'credit' ELSE 'debit' END, r.amount, v_balance, v_new,
          'admin_adjustment', r.reason, 'admin_adjustment', r.id, 'suq_ai_admin', 'completed', v_meta)
  RETURNING id INTO v_tx;

  UPDATE public.points_adjustment_requests
     SET status = 'executed', transaction_id = v_tx, executed_at = now(),
         decided_by = CASE WHEN p_actor <> requester_id THEN p_actor ELSE decided_by END,
         decided_at = CASE WHEN p_actor <> requester_id THEN now() ELSE decided_at END
   WHERE id = r.id;
  PERFORM public.zahla_audit_insert(p_actor, 'points_adjustment_executed', 'points_adjustment_request', r.id,
    'تعديل نقاط منفَّذ: ' || r.direction || ' ' || r.amount::text, r.shop_id,
    jsonb_build_object('request_id', r.id, 'requester_id', r.requester_id, 'approved_by', CASE WHEN p_actor <> r.requester_id THEN p_actor ELSE NULL END,
      'target_user_id', r.target_user_id, 'direction', r.direction, 'amount', r.amount, 'balance_before', v_balance,
      'balance_after', v_new, 'reason', r.reason, 'mode', r.mode_at_request, 'transaction_id', v_tx, 'self_adjustment', v_self));
  RETURN jsonb_build_object('ok', true, 'status', 'executed', 'request_id', r.id, 'transaction_id', v_tx,
                            'balance_before', v_balance, 'balance_after', v_new);
END $$;

-- الدالتان الداخليتان لا تُمنحان لأي دور (حتى service_role): تُستدعيان فقط من دوال SECURITY DEFINER أدناه بصلاحية المالك
REVOKE ALL ON FUNCTION public.zahla_points_fail(uuid,uuid,text,jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.zahla_execute_points_adjustment(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ───────── 3) واجهة الدوال ─────────
CREATE OR REPLACE FUNCTION public.request_points_adjustment(
  p_target_user_id uuid, p_direction text, p_amount numeric, p_reason text, p_idempotency_key uuid,
  p_shop_id uuid DEFAULT NULL, p_metadata jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid(); v_super boolean; perm public.admin_points_permissions%ROWTYPE; v_found boolean;
  v_mode text; v_opcap numeric; v_reason text := btrim(coalesce(p_reason,'')); v_meta jsonb; v_in jsonb := coalesce(p_metadata,'{}'::jsonb);
  v_fp text; v_existing public.points_adjustment_requests%ROWTYPE; v_id uuid; v_res jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid AND account_status = 'active') THEN RAISE EXCEPTION 'الحساب غير نشط'; END IF;
  IF p_target_user_id IS NULL OR p_idempotency_key IS NULL THEN RAISE EXCEPTION 'بيانات ناقصة'; END IF;
  IF p_direction IS NULL OR p_direction NOT IN ('add','deduct') THEN RAISE EXCEPTION 'اتجاه التعديل غير صحيح'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 1000000000 OR p_amount::text IN ('NaN','Infinity') THEN RAISE EXCEPTION 'عدد النقاط غير صالح'; END IF;
  IF char_length(v_reason) < 10 OR char_length(v_reason) > 500 THEN RAISE EXCEPTION 'السبب مطلوب (10 إلى 500 حرف)'; END IF;
  IF jsonb_typeof(v_in) <> 'object' OR octet_length(v_in::text) > 2048 THEN RAISE EXCEPTION 'metadata غير صالحة'; END IF;
  v_meta := jsonb_strip_nulls(jsonb_build_object('ticket_ref', left(v_in->>'ticket_ref', 100), 'ui_action', left(v_in->>'ui_action', 100)));

  v_super := public.zahla_is_active_super_admin(v_uid);
  v_fp := encode(sha256(convert_to(concat_ws('|', p_target_user_id::text, p_direction, trim_scale(p_amount)::text,
            coalesce(p_shop_id::text,''), v_reason, v_meta::text), 'UTF8')), 'hex');

  -- تسلسل الطلبات بنفس المفتاح
  PERFORM pg_advisory_xact_lock(hashtextextended('zahla_points_req:' || v_uid::text || ':' || p_idempotency_key::text, 0));
  SELECT * INTO v_existing FROM public.points_adjustment_requests WHERE requester_id = v_uid AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF v_existing.request_fingerprint <> v_fp THEN
      PERFORM public.zahla_audit_insert(v_uid, 'points_adjustment_denied', 'points_adjustment_request', v_existing.id,
        'إعادة استخدام مفتاح idempotency ببيانات مختلفة', NULL,
        jsonb_build_object('code','idempotency_key_reused','request_id',v_existing.id));
      RETURN jsonb_build_object('ok', false, 'code', 'idempotency_key_reused', 'request_id', v_existing.id);
    END IF;
    RETURN jsonb_build_object('ok', v_existing.status IN ('pending','executed'), 'duplicate', true, 'status', v_existing.status,
                              'request_id', v_existing.id, 'transaction_id', v_existing.transaction_id, 'code', v_existing.failure_code);
  END IF;

  SELECT * INTO perm FROM public.admin_points_permissions WHERE admin_user_id = v_uid FOR SHARE;
  v_found := FOUND;
  IF v_super THEN v_mode := 'super_admin';
  ELSIF NOT public.zahla_is_active_staff_admin(v_uid) THEN v_mode := 'denied';
  ELSE v_mode := CASE WHEN NOT v_found THEN 'denied' WHEN p_direction = 'add' THEN perm.add_mode ELSE perm.deduct_mode END; END IF;
  IF v_mode = 'denied' THEN
    PERFORM public.zahla_audit_insert(v_uid, 'points_adjustment_denied', 'points_adjustment_attempt', p_idempotency_key, 'محاولة تعديل نقاط بدون صلاحية', NULL,
      jsonb_build_object('code','permission_denied','target_user_id',p_target_user_id,'direction',p_direction,'amount',p_amount));
    RETURN jsonb_build_object('ok', false, 'code', 'permission_denied');
  END IF;
  IF p_target_user_id = v_uid AND NOT v_super AND NOT coalesce(perm.can_self_adjust, false) THEN
    PERFORM public.zahla_audit_insert(v_uid, 'points_adjustment_denied', 'points_adjustment_attempt', p_idempotency_key, 'محاولة تعديل الرصيد الشخصي', NULL,
      jsonb_build_object('code','self_adjust_forbidden','direction',p_direction,'amount',p_amount));
    RETURN jsonb_build_object('ok', false, 'code', 'self_adjust_forbidden');
  END IF;
  v_opcap := CASE WHEN NOT v_found THEN NULL WHEN p_direction = 'add' THEN perm.add_per_op_cap ELSE perm.deduct_per_op_cap END;
  IF v_opcap IS NOT NULL AND p_amount > v_opcap THEN
    PERFORM public.zahla_audit_insert(v_uid, 'points_adjustment_denied', 'points_adjustment_attempt', p_idempotency_key, 'تجاوز سقف العملية', NULL,
      jsonb_build_object('code','per_op_cap_exceeded','cap',v_opcap,'target_user_id',p_target_user_id,'direction',p_direction,'amount',p_amount));
    RETURN jsonb_build_object('ok', false, 'code', 'per_op_cap_exceeded');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id AND account_status = 'active') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'target_invalid');
  END IF;
  -- ملكية المتجر تُفحص قبل إنشاء الطلب وقبل أي تدقيق يحمل shop_id (المتجر يجب أن يخص المستخدم المستهدف)
  IF p_shop_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.shops WHERE id = p_shop_id AND owner_id = p_target_user_id) THEN
    PERFORM public.zahla_audit_insert(v_uid, 'points_adjustment_denied', 'points_adjustment_attempt', p_idempotency_key, 'متجر لا يخص المستخدم المستهدف', NULL,
      jsonb_build_object('code','shop_mismatch','target_user_id',p_target_user_id,'direction',p_direction,'amount',p_amount));
    RETURN jsonb_build_object('ok', false, 'code', 'shop_mismatch');
  END IF;

  INSERT INTO public.points_adjustment_requests(requester_id, idempotency_key, request_fingerprint, target_user_id, shop_id, direction,
                                                amount, reason, metadata, mode_at_request, expires_at)
  VALUES (v_uid, p_idempotency_key, v_fp, p_target_user_id, p_shop_id, p_direction, p_amount, v_reason, v_meta, v_mode,
          now() + interval '7 days')
  RETURNING id INTO v_id;

  IF v_mode = 'approval' THEN
    PERFORM public.zahla_audit_insert(v_uid, 'points_adjustment_requested', 'points_adjustment_request', v_id,
      'طلب تعديل نقاط بانتظار الموافقة', p_shop_id,
      jsonb_build_object('request_id',v_id,'target_user_id',p_target_user_id,'direction',p_direction,'amount',p_amount,'reason',v_reason));
    RETURN jsonb_build_object('ok', true, 'status', 'pending', 'request_id', v_id);
  END IF;
  v_res := public.zahla_execute_points_adjustment(v_id, v_uid);
  RETURN v_res;
END $$;

CREATE OR REPLACE FUNCTION public.decide_points_adjustment(p_request_id uuid, p_decision text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_uid uuid := auth.uid(); r public.points_adjustment_requests%ROWTYPE; v_note text := btrim(coalesce(p_note,''));
BEGIN
  IF v_uid IS NULL OR NOT public.zahla_is_active_super_admin(v_uid) THEN RAISE EXCEPTION 'متاح لحساب Super Admin نشط فقط'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approve','reject') THEN RAISE EXCEPTION 'قرار غير صحيح'; END IF;
  SELECT * INTO r FROM public.points_adjustment_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الطلب غير موجود'; END IF;
  IF r.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', r.status = 'executed' AND p_decision = 'approve', 'duplicate', true, 'status', r.status,
                              'request_id', r.id, 'transaction_id', r.transaction_id);
  END IF;
  IF r.mode_at_request <> 'approval' THEN RETURN jsonb_build_object('ok', false, 'code', 'not_approval_request', 'request_id', r.id); END IF;
  IF r.expires_at <= now() THEN
    UPDATE public.points_adjustment_requests SET status = 'expired', decided_by = v_uid, decided_at = now() WHERE id = r.id;
    PERFORM public.zahla_audit_insert(v_uid, 'points_adjustment_expired', 'points_adjustment_request', r.id, 'انتهت صلاحية الطلب', r.shop_id,
      jsonb_build_object('request_id', r.id, 'requester_id', r.requester_id));
    RETURN jsonb_build_object('ok', false, 'code', 'expired', 'status', 'expired', 'request_id', r.id);
  END IF;
  IF r.requester_id = v_uid THEN RETURN jsonb_build_object('ok', false, 'code', 'self_approval_forbidden', 'request_id', r.id); END IF;
  IF p_decision = 'reject' THEN
    IF char_length(v_note) < 3 THEN RAISE EXCEPTION 'سبب الرفض مطلوب'; END IF;
    UPDATE public.points_adjustment_requests SET status = 'rejected', decided_by = v_uid, decided_at = now(), decision_note = left(v_note, 500) WHERE id = r.id;
    PERFORM public.zahla_audit_insert(v_uid, 'points_adjustment_rejected', 'points_adjustment_request', r.id, 'رفض طلب تعديل نقاط', r.shop_id,
      jsonb_build_object('request_id', r.id, 'requester_id', r.requester_id, 'target_user_id', r.target_user_id, 'note', left(v_note, 500)));
    RETURN jsonb_build_object('ok', true, 'status', 'rejected', 'request_id', r.id);
  END IF;
  IF v_note <> '' THEN UPDATE public.points_adjustment_requests SET decision_note = left(v_note, 500) WHERE id = r.id; END IF;
  RETURN public.zahla_execute_points_adjustment(r.id, v_uid);
END $$;

CREATE OR REPLACE FUNCTION public.cancel_points_adjustment_request(p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_uid uuid := auth.uid(); r public.points_adjustment_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  SELECT * INTO r FROM public.points_adjustment_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR r.requester_id <> v_uid THEN RAISE EXCEPTION 'الطلب غير موجود'; END IF;
  IF r.status <> 'pending' THEN RETURN jsonb_build_object('ok', false, 'code', 'not_pending', 'status', r.status); END IF;
  UPDATE public.points_adjustment_requests SET status = 'cancelled', decided_by = v_uid, decided_at = now() WHERE id = r.id;
  PERFORM public.zahla_audit_insert(v_uid, 'points_adjustment_cancelled', 'points_adjustment_request', r.id, 'إلغاء طلب تعديل نقاط', r.shop_id,
    jsonb_build_object('request_id', r.id));
  RETURN jsonb_build_object('ok', true, 'status', 'cancelled', 'request_id', r.id);
END $$;

CREATE OR REPLACE FUNCTION public.set_admin_points_permissions(
  p_admin_user_id uuid, p_add_mode text, p_deduct_mode text,
  p_add_per_op_cap numeric DEFAULT NULL, p_add_daily_cap numeric DEFAULT NULL,
  p_deduct_per_op_cap numeric DEFAULT NULL, p_deduct_daily_cap numeric DEFAULT NULL,
  p_can_self_adjust boolean DEFAULT false, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_uid uuid := auth.uid(); v_old jsonb; v_new public.admin_points_permissions%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.zahla_is_active_super_admin(v_uid) THEN RAISE EXCEPTION 'متاح لحساب Super Admin نشط فقط'; END IF;
  IF p_admin_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_admin_user_id) THEN RAISE EXCEPTION 'المستخدم غير موجود'; END IF;
  IF NOT public.zahla_is_active_staff_admin(p_admin_user_id) AND NOT public.zahla_is_active_super_admin(p_admin_user_id) THEN RAISE EXCEPTION 'لا تُمنح صلاحيات النقاط إلا لموظف إداري نشط (جدول admins، الحالة active)'; END IF;
  IF p_add_mode NOT IN ('denied','approval','direct') OR p_deduct_mode NOT IN ('denied','approval','direct') THEN RAISE EXCEPTION 'وضع غير صحيح'; END IF;
  SELECT to_jsonb(p) INTO v_old FROM public.admin_points_permissions p WHERE admin_user_id = p_admin_user_id FOR UPDATE;
  INSERT INTO public.admin_points_permissions(admin_user_id, add_mode, deduct_mode, add_per_op_cap, add_daily_cap, deduct_per_op_cap,
                                              deduct_daily_cap, can_self_adjust, note, updated_by)
  VALUES (p_admin_user_id, p_add_mode, p_deduct_mode, p_add_per_op_cap, p_add_daily_cap, p_deduct_per_op_cap, p_deduct_daily_cap,
          coalesce(p_can_self_adjust,false), left(p_note,500), v_uid)
  ON CONFLICT (admin_user_id) DO UPDATE SET add_mode = EXCLUDED.add_mode, deduct_mode = EXCLUDED.deduct_mode,
     add_per_op_cap = EXCLUDED.add_per_op_cap, add_daily_cap = EXCLUDED.add_daily_cap,
     deduct_per_op_cap = EXCLUDED.deduct_per_op_cap, deduct_daily_cap = EXCLUDED.deduct_daily_cap,
     can_self_adjust = EXCLUDED.can_self_adjust, note = EXCLUDED.note, updated_by = v_uid, updated_at = now()
  RETURNING * INTO v_new;
  PERFORM public.zahla_audit_insert(v_uid, 'admin_points_permissions_changed', 'admin_points_permissions', p_admin_user_id,
    'تغيير صلاحيات النقاط', NULL,
    jsonb_build_object('target_user_id', p_admin_user_id, 'old', v_old, 'new', to_jsonb(v_new)));
  RETURN jsonb_build_object('ok', true, 'admin_user_id', p_admin_user_id);
END $$;

REVOKE ALL ON FUNCTION public.request_points_adjustment(uuid,text,numeric,text,uuid,uuid,jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.decide_points_adjustment(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_points_adjustment_request(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_admin_points_permissions(uuid,text,text,numeric,numeric,numeric,numeric,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_points_adjustment(uuid,text,numeric,text,uuid,uuid,jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.decide_points_adjustment(uuid,text,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_points_adjustment_request(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_admin_points_permissions(uuid,text,text,numeric,numeric,numeric,numeric,boolean,text) TO authenticated, service_role;

COMMIT;

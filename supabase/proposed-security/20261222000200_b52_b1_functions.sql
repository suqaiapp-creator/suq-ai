-- ZAHLA B5.2-B1 (v3) — محرك الصلاحيات + إدارة الأدوار والتخصيصات والموظفين والأقسام (سوبر أدمن فقط، تدقيق داخل المعاملة)
-- rollback: 20261222000200_b52_b1_functions.rollback.sql
BEGIN;
DO $pre$ BEGIN IF to_regclass('public.staff_roles') IS NULL THEN RAISE EXCEPTION 'B5.2-B1: طبّق المرحلة A أولاً'; END IF; END $pre$;

-- ───── مساعدات داخلية (لا EXECUTE للعميل) ─────
CREATE OR REPLACE FUNCTION public.zahla_require_sa() RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := auth.uid(); BEGIN
  IF v IS NULL OR NOT public.zahla_is_active_super_admin(v) THEN RAISE EXCEPTION 'متاح لحساب Super Admin نشط فقط' USING ERRCODE='42501'; END IF; RETURN v; END $$;

CREATE OR REPLACE FUNCTION public.zahla_reason(p text) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = ''
AS $$ BEGIN IF p IS NULL OR char_length(btrim(p)) < 5 OR char_length(p) > 500 THEN RAISE EXCEPTION 'السبب مطلوب (5 إلى 500 حرف)'; END IF; RETURN btrim(p); END $$;

-- معرّف والم الثابت (مؤكَّد من قاعدة البيانات). والم خارج طبقة مساعدي الموظفين الجديدة ولا تعدّله دوال staff_* هذه
CREATE OR REPLACE FUNCTION public.zahla_walm_id() RETURNS uuid LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$ SELECT '0c8860cb-e186-45e9-b843-a408b51a9275'::uuid $$;

-- قرار الصلاحية الفعلي لمستخدم: تخصيص فردي ← دور نشط ← ممنوع. المفاتيح غير المعروفة والمخطط لها وsa_only ممنوعة دائماً
CREATE OR REPLACE FUNCTION public.zahla_staff_mode(p_uid uuid, p_key text, p_action text) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE c public.staff_permission_catalog%ROWTYPE; a record; v_ov text; v_role text; v_mode text; pp public.admin_points_permissions%ROWTYPE;
BEGIN
  SELECT * INTO c FROM public.staff_permission_catalog WHERE perm_key = p_key AND action = p_action;
  IF NOT FOUND OR c.status <> 'active' THEN RETURN 'denied'; END IF;  -- غير معروف أو غير مربوط بحاجز خادم: ممنوع للجميع
  IF p_uid IS NOT NULL AND public.zahla_is_active_super_admin(p_uid) THEN RETURN 'direct'; END IF;
  IF c.sa_only OR p_uid IS NULL THEN RETURN 'denied'; END IF;
  IF NOT public.zahla_is_active_staff_admin(p_uid) THEN RETURN 'denied'; END IF;  -- نفس شرط دوال النقاط المعتمدة (B4)
  SELECT ad.id, ad.role_id INTO a FROM public.admins ad WHERE ad.user_id = p_uid AND ad.status = 'active';
  IF NOT FOUND THEN RETURN 'denied'; END IF;
  IF c.external_source = 'points' THEN  -- المصدر الوحيد: admin_points_permissions (لا مصدر مالي موازٍ)
    SELECT * INTO pp FROM public.admin_points_permissions WHERE admin_user_id = p_uid;
    IF NOT FOUND THEN RETURN 'denied'; END IF;
    RETURN CASE p_key WHEN 'points.add' THEN pp.add_mode WHEN 'points.deduct' THEN pp.deduct_mode ELSE 'denied' END;
  END IF;
  SELECT mode INTO v_ov FROM public.staff_permission_overrides WHERE admin_id = a.id AND perm_key = p_key AND action = p_action AND revoked_at IS NULL;
  IF v_ov IS NULL AND a.role_id IS NOT NULL THEN
    SELECT rp.mode INTO v_role FROM public.staff_role_permissions rp JOIN public.staff_roles r ON r.id = rp.role_id AND r.status = 'active'
     WHERE rp.role_id = a.role_id AND rp.perm_key = p_key AND rp.action = p_action;
  END IF;
  v_mode := coalesce(v_ov, v_role, 'denied');
  IF v_mode = 'denied' THEN RETURN 'denied'; END IF;
  IF p_action <> 'view' AND EXISTS (SELECT 1 FROM public.staff_permission_catalog WHERE perm_key = p_key AND action = 'view')
     AND public.zahla_staff_mode(p_uid, p_key, 'view') = 'denied' THEN RETURN 'denied'; END IF;
  IF v_mode = 'approval' AND (NOT c.approval_path OR p_action = 'approve') THEN RETURN 'denied'; END IF;
  RETURN v_mode;
END $$;

-- إثبات قبول فعلي مربوط بالدعوة نفسها: app_metadata.zahla_invitation_id (لا يعدّله المستخدم، يضعه الخادم بمفتاح الخدمة) + بريد مؤكَّد + كلمة مرور موضوعة + حساب غير محظور
CREATE OR REPLACE FUNCTION public.zahla_invite_proof(p_auth_user_id uuid, p_email text, p_invitation_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT p_invitation_id IS NOT NULL AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_auth_user_id AND lower(u.email) = p_email
   AND (u.raw_app_meta_data->>'zahla_invitation_id') = p_invitation_id::text
   AND u.email_confirmed_at IS NOT NULL AND coalesce(u.encrypted_password,'') <> '' AND (u.banned_until IS NULL OR u.banned_until < now())) $$;

CREATE OR REPLACE FUNCTION public.staff_permission(p_key text, p_action text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT CASE WHEN auth.uid() IS NULL THEN 'denied' ELSE public.zahla_staff_mode(auth.uid(), p_key, p_action) END $$;

-- قرار الصلاحية ≠ إذن التنفيذ: العمليات المحمية تستدعي هذه الدالة وتُفشل أي وضع غير direct. وضع approval يعني «يحق له رفع طلب» فقط
CREATE OR REPLACE FUNCTION public.staff_assert_direct(p_key text, p_action text) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$ BEGIN IF public.staff_permission(p_key, p_action) <> 'direct' THEN RAISE EXCEPTION 'غير مصرح بالتنفيذ المباشر' USING ERRCODE='42501'; END IF; END $$;

CREATE OR REPLACE FUNCTION public.staff_my_permissions() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT coalesce(jsonb_object_agg(perm_key||':'||action, public.zahla_staff_mode(auth.uid(), perm_key, action)), '{}'::jsonb) FROM public.staff_permission_catalog WHERE auth.uid() IS NOT NULL $$;

CREATE OR REPLACE FUNCTION public.staff_effective_permissions(p_admin_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v_u uuid; BEGIN
  PERFORM public.zahla_require_sa();
  SELECT user_id INTO v_u FROM public.admins WHERE id = p_admin_id; IF NOT FOUND THEN RAISE EXCEPTION 'الموظف غير موجود'; END IF;
  RETURN (SELECT coalesce(jsonb_object_agg(perm_key||':'||action, public.zahla_staff_mode(v_u, perm_key, action)), '{}'::jsonb) FROM public.staff_permission_catalog);
END $$;

-- ───── الأدوار ─────
CREATE OR REPLACE FUNCTION public.staff_upsert_role(p_role_id uuid, p_name text, p_description text, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); old jsonb; new_r public.staff_roles%ROWTYPE;
BEGIN
  IF p_role_id IS NULL THEN
    INSERT INTO public.staff_roles(name, description, created_by, updated_by) VALUES (btrim(p_name), p_description, v, v) RETURNING * INTO new_r;
  ELSE
    SELECT to_jsonb(x) INTO old FROM public.staff_roles x WHERE id = p_role_id FOR UPDATE; IF old IS NULL THEN RAISE EXCEPTION 'الدور غير موجود'; END IF;
    UPDATE public.staff_roles SET name = btrim(p_name), description = p_description, updated_by = v, updated_at = now() WHERE id = p_role_id RETURNING * INTO new_r;
  END IF;
  PERFORM public.zahla_audit_insert(v, 'staff_role_saved', 'staff_role', new_r.id, 'حفظ دور', NULL, jsonb_build_object('old', old, 'new', to_jsonb(new_r), 'reason', r));
  RETURN jsonb_build_object('ok', true, 'role_id', new_r.id);
END $$;

CREATE OR REPLACE FUNCTION public.staff_set_role_status(p_role_id uuid, p_status text, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); o text; n int;
BEGIN
  IF p_status NOT IN ('active','archived') THEN RAISE EXCEPTION 'حالة غير صحيحة'; END IF;
  SELECT status INTO o FROM public.staff_roles WHERE id = p_role_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'الدور غير موجود'; END IF;
  UPDATE public.staff_roles SET status = p_status, updated_by = v, updated_at = now() WHERE id = p_role_id;
  SELECT count(*) INTO n FROM public.admins WHERE role_id = p_role_id;
  PERFORM public.zahla_audit_insert(v, 'staff_role_status_changed', 'staff_role', p_role_id, 'تغيير حالة دور', NULL,
    jsonb_build_object('old', o, 'new', p_status, 'reason', r, 'affected_staff', n));
  RETURN jsonb_build_object('ok', true, 'affected_staff', n);
END $$;

CREATE OR REPLACE FUNCTION public.staff_set_role_permission(p_role_id uuid, p_key text, p_action text, p_mode text, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); c public.staff_permission_catalog%ROWTYPE; o text; n int;
BEGIN
  IF p_mode IS NOT NULL AND p_mode NOT IN ('denied','approval','direct') THEN RAISE EXCEPTION 'وضع غير صحيح'; END IF;
  PERFORM 1 FROM public.staff_roles WHERE id = p_role_id AND status = 'active' FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'الدور غير موجود أو مؤرشف'; END IF;
  SELECT * INTO c FROM public.staff_permission_catalog WHERE perm_key = p_key AND action = p_action; IF NOT FOUND THEN RAISE EXCEPTION 'مفتاح أو فعل غير معروف'; END IF;
  IF c.status <> 'active' OR c.sa_only OR c.external_source IS NOT NULL THEN RAISE EXCEPTION 'هذه الصلاحية لا تُمنح عبر الأدوار'; END IF;
  IF p_mode = 'approval' AND (NOT c.approval_path OR p_action = 'approve') THEN RAISE EXCEPTION 'لا يوجد مسار موافقة آمن لهذه العملية'; END IF;
  SELECT mode INTO o FROM public.staff_role_permissions WHERE role_id = p_role_id AND perm_key = p_key AND action = p_action;
  IF p_mode IS NULL OR p_mode = 'denied' THEN DELETE FROM public.staff_role_permissions WHERE role_id = p_role_id AND perm_key = p_key AND action = p_action;
  ELSE INSERT INTO public.staff_role_permissions(role_id, perm_key, action, mode, set_by) VALUES (p_role_id, p_key, p_action, p_mode, v)
       ON CONFLICT (role_id, perm_key, action) DO UPDATE SET mode = EXCLUDED.mode, set_by = v, set_at = now(); END IF;
  SELECT count(*) INTO n FROM public.admins WHERE role_id = p_role_id;
  PERFORM public.zahla_audit_insert(v, 'staff_role_permission_changed', 'staff_role', p_role_id, 'تغيير صلاحية دور', NULL,
    jsonb_build_object('perm_key', p_key, 'action', p_action, 'old', o, 'new', coalesce(p_mode,'denied'), 'reason', r, 'affected_staff', n));
  RETURN jsonb_build_object('ok', true, 'affected_staff', n);
END $$;

CREATE OR REPLACE FUNCTION public.staff_set_override(p_admin_id uuid, p_key text, p_action text, p_mode text, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); a public.admins%ROWTYPE; c public.staff_permission_catalog%ROWTYPE; o text;
BEGIN
  IF p_mode IS NOT NULL AND p_mode NOT IN ('denied','approval','direct') THEN RAISE EXCEPTION 'وضع غير صحيح'; END IF;
  SELECT * INTO a FROM public.admins WHERE id = p_admin_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'الموظف غير موجود'; END IF;
  IF a.status <> 'active' THEN RAISE EXCEPTION 'التخصيص لموظف نشط فقط (الموقوف/المؤرشف/المدعو لا تُعدَّل صلاحياته؛ تُستعاد بقرار صريح بعد التفعيل)'; END IF;
  IF a.user_id = v THEN RAISE EXCEPTION 'لا يعدّل المستخدم صلاحيات نفسه'; END IF;
  SELECT * INTO c FROM public.staff_permission_catalog WHERE perm_key = p_key AND action = p_action; IF NOT FOUND THEN RAISE EXCEPTION 'مفتاح أو فعل غير معروف'; END IF;
  IF c.sa_only OR c.external_source IS NOT NULL OR (c.status <> 'active' AND p_mode IN ('approval','direct')) THEN RAISE EXCEPTION 'قيد صلب: لا تُمنح هذه الصلاحية فردياً'; END IF;
  IF p_mode = 'approval' AND (NOT c.approval_path OR p_action = 'approve') THEN RAISE EXCEPTION 'لا يوجد مسار موافقة آمن لهذه العملية'; END IF;
  SELECT mode INTO o FROM public.staff_permission_overrides WHERE admin_id = p_admin_id AND perm_key = p_key AND action = p_action AND revoked_at IS NULL;
  IF p_mode IS NULL THEN DELETE FROM public.staff_permission_overrides WHERE admin_id = p_admin_id AND perm_key = p_key AND action = p_action AND revoked_at IS NULL;
  ELSE INSERT INTO public.staff_permission_overrides(admin_id, perm_key, action, mode, set_by, reason) VALUES (p_admin_id, p_key, p_action, p_mode, v, r)
       ON CONFLICT (admin_id, perm_key, action) DO UPDATE SET mode = EXCLUDED.mode, set_by = v, set_at = now(), reason = r, revoked_at = NULL, revoked_by = NULL, revoke_reason = NULL; END IF;
  PERFORM public.zahla_audit_insert(v, 'staff_override_changed', 'admin', p_admin_id, 'تغيير تخصيص فردي', NULL,
    jsonb_build_object('perm_key', p_key, 'action', p_action, 'old', o, 'new', p_mode, 'reason', r));
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE OR REPLACE FUNCTION public.staff_assign_role(p_admin_id uuid, p_role_id uuid, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); a public.admins%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.admins WHERE id = p_admin_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'الموظف غير موجود'; END IF;
  IF a.user_id = v THEN RAISE EXCEPTION 'لا يعدّل المستخدم دوره بنفسه'; END IF;
  IF p_role_id IS NOT NULL AND a.status <> 'active' THEN RAISE EXCEPTION 'تعيين دور لموظف نشط فقط (فصل الدور مسموح لأي حالة)'; END IF;
  IF p_role_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.staff_roles WHERE id = p_role_id AND status = 'active') THEN RAISE EXCEPTION 'الدور غير موجود أو مؤرشف'; END IF;
  UPDATE public.admins SET role_id = p_role_id WHERE id = p_admin_id;
  PERFORM public.zahla_audit_insert(v, 'staff_role_assigned', 'admin', p_admin_id, 'تعيين دور', NULL, jsonb_build_object('old', a.role_id, 'new', p_role_id, 'reason', r));
  RETURN jsonb_build_object('ok', true);
END $$;

-- ───── ملف الموظف والحالة ─────
CREATE OR REPLACE FUNCTION public.staff_update_profile(p_admin_id uuid, p_department_id uuid, p_full_name text, p_title text, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); old jsonb;
BEGIN
  SELECT jsonb_build_object('department_id', department_id, 'full_name', full_name, 'title', title) INTO old FROM public.admins WHERE id = p_admin_id FOR UPDATE;
  IF old IS NULL THEN RAISE EXCEPTION 'الموظف غير موجود'; END IF;
  IF p_department_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.departments WHERE id = p_department_id AND status = 'active') THEN RAISE EXCEPTION 'القسم غير موجود أو مؤرشف'; END IF;
  IF p_full_name IS NULL OR char_length(btrim(p_full_name)) < 2 OR char_length(p_full_name) > 120 THEN RAISE EXCEPTION 'الاسم غير صالح'; END IF;
  UPDATE public.admins SET department_id = p_department_id, full_name = btrim(p_full_name), title = left(p_title,120) WHERE id = p_admin_id;
  PERFORM public.zahla_audit_insert(v, 'staff_profile_updated', 'admin', p_admin_id, 'تعديل ملف موظف', NULL,
    jsonb_build_object('old', old, 'new', jsonb_build_object('department_id', p_department_id, 'full_name', btrim(p_full_name), 'title', p_title), 'reason', r));
  RETURN jsonb_build_object('ok', true);
END $$;

-- ترتيب الأقفال الموحّد في كل المسارات: staff_invitations ← admins ← points_adjustment_requests ← admin_points_permissions (يطابق تنفيذ النقاط: الطلب ثم الصلاحية)
CREATE OR REPLACE FUNCTION public.staff_set_status(p_admin_id uuid, p_status text, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); a public.admins%ROWTYPE; old_pp jsonb; old_ov jsonb; req_ids uuid[] := '{}'; n_req int := 0; q uuid;
BEGIN
  IF p_status NOT IN ('active','suspended','archived') THEN RAISE EXCEPTION 'حالة غير صحيحة'; END IF;
  SELECT * INTO a FROM public.admins WHERE id = p_admin_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'الموظف غير موجود'; END IF;
  IF a.user_id = v THEN RAISE EXCEPTION 'لا يغيّر المستخدم حالة نفسه'; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = a.user_id AND is_super_admin) THEN RAISE EXCEPTION 'لا يمكن تغيير حالة Super Admin من هنا'; END IF;
  -- الانتقالات المسموحة فقط: active→suspended|archived، suspended→active|archived. المدعو يُفعَّل عبر staff_activate ويُلغى عبر staff_invitation_cancel. المؤرشف نهائي
  IF NOT ((a.status = 'active' AND p_status IN ('suspended','archived')) OR (a.status = 'suspended' AND p_status IN ('active','archived'))) THEN
    RAISE EXCEPTION 'انتقال غير مسموح من % إلى % (المدعو عبر staff_activate، والمؤرشف نهائي)', a.status, p_status; END IF;
  IF p_status IN ('suspended','archived') THEN
    -- الطلب ثم الصلاحية (FOR UPDATE) كتنفيذ النقاط. طلب جديد متزامن يحجز صف الصلاحية FOR SHARE فننتظره ثم يُلغى بالـ UPDATE التالي (لقطة جديدة)، وبعد إيقافنا ترفضه request_points_adjustment لأن الموظف لم يعد active
    PERFORM 1 FROM public.points_adjustment_requests WHERE requester_id = a.user_id AND status = 'pending' ORDER BY id FOR UPDATE;
    SELECT to_jsonb(p) INTO old_pp FROM public.admin_points_permissions p WHERE admin_user_id = a.user_id FOR UPDATE;
    SELECT coalesce(jsonb_agg(to_jsonb(o)), '[]'::jsonb) INTO old_ov FROM public.staff_permission_overrides o WHERE admin_id = p_admin_id AND revoked_at IS NULL;
    INSERT INTO public.staff_permission_history(admin_id, event, snapshot, reason, actor)
      VALUES (p_admin_id, 'revoked_on_'||p_status, jsonb_build_object('points_permissions', old_pp, 'overrides', old_ov, 'role_id', a.role_id), r, v);
    UPDATE public.admin_points_permissions SET add_mode='denied', deduct_mode='denied', add_per_op_cap=NULL, add_daily_cap=NULL, deduct_per_op_cap=NULL, deduct_daily_cap=NULL,
           can_self_adjust=false, note='revoked on '||p_status, updated_by=v, updated_at=now() WHERE admin_user_id = a.user_id;
    UPDATE public.staff_permission_overrides SET revoked_at = now(), revoked_by = v, revoke_reason = r WHERE admin_id = p_admin_id AND revoked_at IS NULL;
    -- لا يمسّ إلا حالة الطلب المعلّق (الحارس يسمح pending→cancelled)؛ لا أرصدة ولا معاملات
    WITH c AS (UPDATE public.points_adjustment_requests SET status='cancelled', decided_by=v, decided_at=now(), decision_note='cancelled: staff '||p_status
                WHERE requester_id = a.user_id AND status = 'pending' RETURNING id)
    SELECT coalesce(array_agg(id), '{}') INTO req_ids FROM c;
    n_req := coalesce(array_length(req_ids, 1), 0);
    FOREACH q IN ARRAY req_ids LOOP
      PERFORM public.zahla_audit_insert(v, 'points_adjustment_cancelled_by_staff_status', 'points_adjustment_request', q, 'إلغاء طلب نقاط معلّق بسبب '||p_status, NULL,
        jsonb_build_object('request_id', q, 'staff_admin_id', p_admin_id, 'staff_user_id', a.user_id, 'reason', r));
    END LOOP;
    PERFORM public.zahla_audit_insert(v, 'staff_permissions_revoked', 'admin', p_admin_id, 'سحب صلاحيات الموظف عند '||p_status, NULL,
      jsonb_build_object('points_permissions', old_pp, 'overrides', old_ov, 'role_id', a.role_id, 'cancelled_requests', to_jsonb(req_ids), 'reason', r));
  END IF;
  -- الدور يُفصل عند الإيقاف/الأرشفة (يبقى في السجل التاريخي)؛ لا يعود شيء تلقائياً عند التفعيل
  UPDATE public.admins SET status = p_status, status_changed_at = now(), status_changed_by = v, role_id = CASE WHEN p_status IN ('suspended','archived') THEN NULL ELSE role_id END WHERE id = p_admin_id;
  PERFORM public.zahla_audit_insert(v, 'staff_status_changed', 'admin', p_admin_id, 'تغيير حالة موظف', NULL,
    jsonb_build_object('old', a.status, 'new', p_status, 'reason', r, 'cancelled_pending_requests', n_req,
                       'note', CASE WHEN p_status='active' THEN 'لا استعادة تلقائية للصلاحيات المسحوبة' ELSE NULL END));
  RETURN jsonb_build_object('ok', true, 'cancelled_pending_requests', n_req);
END $$;

-- استعادة انتقائية بقرار صريح: عناصر محددة فقط (perm_key, action)، تُعاد مراجعة كل منها على الكتالوج الحالي، وما لا يصلح يُتخطّى مع السبب. صلاحيات النقاط لا تُستعاد هنا أبداً
CREATE OR REPLACE FUNCTION public.staff_restore_overrides(p_admin_id uuid, p_items jsonb, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); a public.admins%ROWTYPE; it jsonb; c public.staff_permission_catalog%ROWTYPE; o public.staff_permission_overrides%ROWTYPE;
  restored jsonb := '[]'::jsonb; skipped jsonb := '[]'::jsonb;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 OR jsonb_array_length(p_items) > 50 THEN RAISE EXCEPTION 'حدّد العناصر المراد استعادتها (من 1 إلى 50)'; END IF;
  SELECT * INTO a FROM public.admins WHERE id = p_admin_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'الموظف غير موجود'; END IF;
  IF a.status <> 'active' OR a.user_id = v THEN RAISE EXCEPTION 'الاستعادة لموظف نشط آخر فقط'; END IF;
  FOR it IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO o FROM public.staff_permission_overrides WHERE admin_id = p_admin_id AND perm_key = it->>'perm_key' AND action = it->>'action' AND revoked_at IS NOT NULL FOR UPDATE;
    IF NOT FOUND THEN skipped := skipped || jsonb_build_array(jsonb_build_object('item', it, 'why', 'لا يوجد تخصيص مسحوب بهذا المفتاح')); CONTINUE; END IF;
    SELECT * INTO c FROM public.staff_permission_catalog WHERE perm_key = o.perm_key AND action = o.action;
    IF NOT FOUND OR c.sa_only OR c.external_source IS NOT NULL OR (c.status <> 'active' AND o.mode <> 'denied')
       OR (o.mode = 'approval' AND (NOT c.approval_path OR o.action = 'approve')) THEN
      skipped := skipped || jsonb_build_array(jsonb_build_object('item', it, 'why', 'لم يعد مسموحاً بحسب الكتالوج الحالي')); CONTINUE; END IF;
    UPDATE public.staff_permission_overrides SET revoked_at = NULL, revoked_by = NULL, revoke_reason = NULL, set_by = v, set_at = now(), reason = r
     WHERE admin_id = p_admin_id AND perm_key = o.perm_key AND action = o.action;
    restored := restored || jsonb_build_array(jsonb_build_object('perm_key', o.perm_key, 'action', o.action, 'mode', o.mode, 'was_revoked_at', o.revoked_at));
  END LOOP;
  PERFORM public.zahla_audit_insert(v, 'staff_overrides_restored', 'admin', p_admin_id, 'استعادة تخصيصات محددة بقرار صريح', NULL, jsonb_build_object('restored', restored, 'skipped', skipped, 'reason', r));
  RETURN jsonb_build_object('ok', true, 'restored', restored, 'skipped', skipped);
END $$;

-- عرض ما سُحب أمنياً (للمراجعة قبل أي استعادة)
CREATE OR REPLACE FUNCTION public.staff_revoked_overrides(p_admin_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$ BEGIN
  PERFORM public.zahla_require_sa();
  RETURN jsonb_build_object(
    'overrides', (SELECT coalesce(jsonb_agg(to_jsonb(o) ORDER BY o.revoked_at), '[]'::jsonb) FROM public.staff_permission_overrides o WHERE o.admin_id = p_admin_id AND o.revoked_at IS NOT NULL),
    'history', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'event', h.event, 'at', h.created_at, 'snapshot', h.snapshot) ORDER BY h.created_at), '[]'::jsonb) FROM public.staff_permission_history h WHERE h.admin_id = p_admin_id));
END $$;

CREATE OR REPLACE FUNCTION public.staff_activate(p_admin_id uuid, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); a public.admins%ROWTYPE; i public.staff_invitations%ROWTYPE;
BEGIN
  -- ترتيب القفل: الدعوة أولاً ثم الموظف (كما في الإلغاء والانتهاء)
  SELECT * INTO i FROM public.staff_invitations WHERE admin_id = p_admin_id AND status = 'accepted' ORDER BY id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'لا توجد دعوة مقبولة صالحة لهذا الموظف'; END IF;
  SELECT * INTO a FROM public.admins WHERE id = p_admin_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'الموظف غير موجود'; END IF;
  IF a.status <> 'invited' OR i.auth_user_id IS DISTINCT FROM a.user_id THEN RAISE EXCEPTION 'التفعيل لموظف بحالة مدعو ودعوته مقبولة ومرتبطة بحسابه فقط (المؤرشف/الموقوف لا يعود من هنا)'; END IF;
  IF i.expires_at < now() THEN RAISE EXCEPTION 'انتهت مهلة الدعوة المقبولة؛ ألغِ الدعوة وابدأ دعوة جديدة'; END IF;
  IF NOT public.zahla_invite_proof(a.user_id, i.email, i.id) THEN RAISE EXCEPTION 'لا يوجد إثبات قبول فعلي مربوط بهذه الدعوة (تأكيد بريد وكلمة مرور وربط الحساب بالدعوة) أو الحساب معطّل'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = a.user_id AND account_status = 'active' AND coalesce(is_super_admin,false) = false) THEN RAISE EXCEPTION 'حساب المستخدم غير نشط أو غير صالح'; END IF;
  UPDATE public.admins SET status='active', activated_at=now(), status_changed_at=now(), status_changed_by=v WHERE id = p_admin_id;
  UPDATE public.staff_invitations SET status='activated', updated_at=now() WHERE id = i.id;
  PERFORM public.zahla_audit_insert(v, 'staff_activated', 'admin', p_admin_id, 'تفعيل موظف', NULL, jsonb_build_object('old', a.status, 'new', 'active', 'invitation_id', i.id, 'reason', r));
  RETURN jsonb_build_object('ok', true);
END $$;

-- ───── الأقسام (أرشفة لا حذف) ─────
CREATE OR REPLACE FUNCTION public.staff_upsert_department(p_dept_id uuid, p_name text, p_description text, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); old jsonb; d_id uuid;
BEGIN
  IF p_name IS NULL OR char_length(btrim(p_name)) < 2 OR char_length(p_name) > 80 THEN RAISE EXCEPTION 'اسم القسم غير صالح'; END IF;
  IF EXISTS (SELECT 1 FROM public.departments WHERE lower(btrim(name)) = lower(btrim(p_name)) AND id IS DISTINCT FROM p_dept_id) THEN RAISE EXCEPTION 'اسم القسم مستخدم'; END IF;
  IF p_dept_id IS NULL THEN INSERT INTO public.departments(name, description) VALUES (btrim(p_name), left(p_description,500)) RETURNING id INTO d_id;
  ELSE SELECT to_jsonb(x) INTO old FROM public.departments x WHERE id = p_dept_id FOR UPDATE; IF old IS NULL THEN RAISE EXCEPTION 'القسم غير موجود'; END IF;
       UPDATE public.departments SET name = btrim(p_name), description = left(p_description,500) WHERE id = p_dept_id; d_id := p_dept_id; END IF;
  PERFORM public.zahla_audit_insert(v, 'department_saved', 'department', d_id, 'حفظ قسم', NULL, jsonb_build_object('old', old, 'name', btrim(p_name), 'reason', r));
  RETURN jsonb_build_object('ok', true, 'department_id', d_id);
END $$;

CREATE OR REPLACE FUNCTION public.staff_set_department_status(p_dept_id uuid, p_status text, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); o text;
BEGIN
  IF p_status NOT IN ('active','archived') THEN RAISE EXCEPTION 'حالة غير صحيحة'; END IF;
  SELECT status INTO o FROM public.departments WHERE id = p_dept_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'القسم غير موجود'; END IF;
  IF p_status = 'archived' AND EXISTS (SELECT 1 FROM public.admins WHERE department_id = p_dept_id AND status IN ('active','invited')) THEN RAISE EXCEPTION 'انقل الموظفين النشطين/المدعوين من القسم أولاً'; END IF;
  UPDATE public.departments SET status = p_status WHERE id = p_dept_id;
  PERFORM public.zahla_audit_insert(v, 'department_status_changed', 'department', p_dept_id, 'تغيير حالة قسم', NULL, jsonb_build_object('old', o, 'new', p_status, 'reason', r));
  RETURN jsonb_build_object('ok', true);
END $$;

-- ───── صلاحيات التنفيذ: سوبر أدمن عبر الجلسة فقط (authenticated يمرّ على zahla_require_sa) ─────
DO $g$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY[
   'zahla_require_sa()','zahla_reason(text)','zahla_staff_mode(uuid,text,text)','zahla_walm_id()','zahla_invite_proof(uuid,text,uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY[
   'staff_permission(text,text)','staff_assert_direct(text,text)','staff_my_permissions()','staff_effective_permissions(uuid)',
   'staff_upsert_role(uuid,text,text,text)','staff_set_role_status(uuid,text,text)','staff_set_role_permission(uuid,text,text,text,text)',
   'staff_set_override(uuid,text,text,text,text)','staff_assign_role(uuid,uuid,text)','staff_update_profile(uuid,uuid,text,text,text)',
   'staff_set_status(uuid,text,text)','staff_restore_overrides(uuid,jsonb,text)','staff_revoked_overrides(uuid)','staff_activate(uuid,text)','staff_upsert_department(uuid,text,text,text)','staff_set_department_status(uuid,text,text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $g$;
COMMIT;

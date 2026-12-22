-- ZAHLA B5.2-B2 (v3) — المساعدون الأذكياء + دعوات الموظفين (دوال فقط؛ لا تنفيذ فعلي للدعوة قبل اعتماد المسار الخادمي)
-- rollback: 20261222000300_b52_b2_assistants_invites.rollback.sql
BEGIN;
DO $pre$ BEGIN IF to_regprocedure('public.zahla_require_sa()') IS NULL THEN RAISE EXCEPTION 'B5.2-B2: طبّق B1 أولاً'; END IF; END $pre$;

CREATE OR REPLACE FUNCTION public.staff_set_assistant(p_ai_id uuid, p_name text, p_specialization text, p_instructions text, p_status text, p_department_id uuid, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); old jsonb;
BEGIN
  IF p_ai_id = public.zahla_walm_id() THEN RAISE EXCEPTION 'والم خارج هذه الدوال: لا تُعدَّل ولا تُربط ولا يتغير نطاقها من هنا، وصلاحياتها الحالية تبقى في مساراتها المعتمدة'; END IF;
  IF p_name IS NULL OR char_length(btrim(p_name)) < 2 OR char_length(p_name) > 80 THEN RAISE EXCEPTION 'اسم المساعد غير صالح'; END IF;
  IF p_status NOT IN ('active','inactive','suspended') THEN RAISE EXCEPTION 'حالة غير صحيحة'; END IF;
  IF p_instructions IS NOT NULL AND char_length(p_instructions) > 4000 THEN RAISE EXCEPTION 'التعليمات أطول من 4000 حرف'; END IF;
  IF p_department_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.departments WHERE id = p_department_id AND status = 'active') THEN RAISE EXCEPTION 'القسم غير موجود أو مؤرشف'; END IF;
  SELECT jsonb_build_object('name', name, 'specialization', specialization, 'status', status, 'department_id', department_id, 'instructions_len', char_length(coalesce(instructions,'')))
    INTO old FROM public.ai_employees WHERE id = p_ai_id FOR UPDATE;
  IF old IS NULL THEN RAISE EXCEPTION 'المساعد غير موجود'; END IF;
  UPDATE public.ai_employees SET name = btrim(p_name), specialization = left(p_specialization,200), instructions = p_instructions, status = p_status, department_id = p_department_id WHERE id = p_ai_id;
  PERFORM public.zahla_audit_insert(v, 'ai_assistant_updated', 'ai_employee', p_ai_id, 'تعديل مساعد ذكي', NULL,
    jsonb_build_object('old', old, 'new', jsonb_build_object('name', btrim(p_name), 'status', p_status, 'department_id', p_department_id, 'instructions_len', char_length(coalesce(p_instructions,''))), 'reason', r));
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE OR REPLACE FUNCTION public.staff_link_assistant(p_ai_id uuid, p_admin_id uuid, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); e public.ai_employees%ROWTYPE;
BEGIN
  IF p_ai_id = public.zahla_walm_id() THEN RAISE EXCEPTION 'والم خارج هذه الدوال: لا تُعدَّل ولا تُربط ولا يتغير نطاقها من هنا، وصلاحياتها الحالية تبقى في مساراتها المعتمدة'; END IF;
  SELECT * INTO e FROM public.ai_employees WHERE id = p_ai_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'المساعد غير موجود'; END IF;
  IF e.assistant_scope = 'senior' THEN RAISE EXCEPTION 'مساعد الإدارة العليا لا يُربط بموظف'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.admins WHERE id = p_admin_id AND status = 'active') THEN RAISE EXCEPTION 'الموظف غير موجود أو غير نشط'; END IF;
  UPDATE public.ai_employees SET admin_id = p_admin_id WHERE id = p_ai_id;
  PERFORM public.zahla_audit_insert(v, 'ai_assistant_linked', 'ai_employee', p_ai_id, 'ربط مساعد بموظف', NULL, jsonb_build_object('old_admin_id', e.admin_id, 'new_admin_id', p_admin_id, 'reason', r));
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE OR REPLACE FUNCTION public.staff_unlink_assistant(p_ai_id uuid, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); e public.ai_employees%ROWTYPE;
BEGIN
  IF p_ai_id = public.zahla_walm_id() THEN RAISE EXCEPTION 'والم خارج هذه الدوال: لا تُعدَّل ولا تُربط ولا يتغير نطاقها من هنا، وصلاحياتها الحالية تبقى في مساراتها المعتمدة'; END IF;
  SELECT * INTO e FROM public.ai_employees WHERE id = p_ai_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'المساعد غير موجود'; END IF;
  IF e.assistant_scope = 'senior' THEN RAISE EXCEPTION 'مساعد الإدارة العليا غير مرتبط أصلاً'; END IF;
  UPDATE public.ai_employees SET admin_id = NULL WHERE id = p_ai_id;  -- يبقى scope=staff: فك الربط لا يمنح أي صلاحية
  PERFORM public.zahla_audit_insert(v, 'ai_assistant_unlinked', 'ai_employee', p_ai_id, 'فك ربط مساعد', NULL, jsonb_build_object('old_admin_id', e.admin_id, 'scope_after', 'staff', 'reason', r));
  RETURN jsonb_build_object('ok', true);
END $$;

-- تسمية نطاق فقط (لا تمنح ولا تسحب أي صلاحية فعلية). senior لا يُمنح إلا لوالم بالـ UUID الثابت وبتأكيد الاسم. الحارس zahla_ai_scope_guard يمنع أي كتابة مباشرة غير هذه الدالة
CREATE OR REPLACE FUNCTION public.staff_set_assistant_scope(p_ai_id uuid, p_scope text, p_confirm_name text, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); e public.ai_employees%ROWTYPE;
BEGIN
  IF p_scope NOT IN ('staff','senior') THEN RAISE EXCEPTION 'نطاق غير صحيح'; END IF;
  IF p_scope = 'senior' AND p_ai_id IS DISTINCT FROM public.zahla_walm_id() THEN RAISE EXCEPTION 'senior لوالم فقط (بالـ UUID المعتمد)؛ أي مساعد آخر يحتاج قراراً وترحيلاً مستقلاً'; END IF;
  SELECT * INTO e FROM public.ai_employees WHERE id = p_ai_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'المساعد غير موجود'; END IF;
  IF p_confirm_name IS DISTINCT FROM e.name THEN RAISE EXCEPTION 'اكتب اسم المساعد حرفياً للتأكيد'; END IF;
  IF p_scope = 'senior' AND (e.admin_id IS NOT NULL OR e.status <> 'active') THEN RAISE EXCEPTION 'senior يتطلب مساعداً نشطاً غير مرتبط بموظف'; END IF;
  IF e.assistant_scope = p_scope THEN RAISE EXCEPTION 'النطاق الحالي نفسه'; END IF;
  PERFORM set_config('zahla.scope_change', 'on', true);  -- لا يكفي وحده: الحارس يتحقق أيضاً أن المنفّذ هو مالك هذه الدالة (current_user)، فلا يستطيع authenticated تجاوزه
  UPDATE public.ai_employees SET assistant_scope = p_scope, scope_set_by = v, scope_set_at = now() WHERE id = p_ai_id;
  PERFORM set_config('zahla.scope_change', 'off', true);
  PERFORM public.zahla_audit_insert(v, 'ai_assistant_scope_changed', 'ai_employee', p_ai_id, 'تغيير نطاق مساعد', NULL, jsonb_build_object('old', e.assistant_scope, 'new', p_scope, 'name', e.name, 'reason', r));
  RETURN jsonb_build_object('ok', true);
END $$;

-- طبقة مساعدي الموظفين الجدد فقط. والم (UUID الثابت) خارجها تماماً: ترجع 'legacy' وتعني «لا قرار من هذه الطبقة؛ تُطبَّق مسارات والم المعتمدة وحواجزها» وليست إذناً.
-- الإذن الفعلي يعني فقط 'direct' أو 'approval'. لا تُربط هذه الدالة بمسارات والم الحالية. لا تلغي أي حاجز تنفيذ لاحق (موافقات الأوامر، حواجز GitHub، دوال النقاط).
CREATE OR REPLACE FUNCTION public.zahla_staff_assistant_may_act(p_ai_id uuid, p_actor uuid, p_key text, p_action text) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$ DECLARE e public.ai_employees%ROWTYPE; c public.staff_permission_catalog%ROWTYPE; su uuid;
BEGIN
  IF p_ai_id = public.zahla_walm_id() THEN RETURN 'legacy'; END IF;
  SELECT * INTO c FROM public.staff_permission_catalog WHERE perm_key = p_key AND action = p_action;
  IF NOT FOUND OR c.status <> 'active' THEN RETURN 'denied'; END IF;
  IF p_action = 'approve' OR c.sa_only OR c.external_source IS NOT NULL THEN RETURN 'denied'; END IF;
  SELECT * INTO e FROM public.ai_employees WHERE id = p_ai_id; IF NOT FOUND OR e.status <> 'active' THEN RETURN 'denied'; END IF;
  IF e.assistant_scope <> 'staff' OR e.admin_id IS NULL THEN RETURN 'denied'; END IF;
  SELECT user_id INTO su FROM public.admins WHERE id = e.admin_id AND status = 'active';
  IF su IS NULL OR su IS DISTINCT FROM p_actor THEN RETURN 'denied'; END IF;
  RETURN public.zahla_staff_mode(su, p_key, p_action);  -- لا يتجاوز صلاحيات موظفه
END $$;

-- ───── الدعوات: المسار الخادمي (مفتاح الخدمة) يستدعي هذه الدوال حول استدعاء Supabase Auth ─────
-- begin → (الخادم يدعو عبر Auth) → complete | fail. لا حسابات يتيمة: complete يفشل ⇒ الخادم يحذف مستخدم Auth ويستدعي fail
CREATE OR REPLACE FUNCTION public.staff_invitation_begin(p_actor uuid, p_email text, p_full_name text, p_title text, p_department_id uuid, p_role_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE em text := lower(btrim(p_email)); v_id uuid; u uuid;
BEGIN
  IF p_actor IS NULL OR NOT public.zahla_is_active_super_admin(p_actor) THEN RAISE EXCEPTION 'متاح لحساب Super Admin نشط فقط' USING ERRCODE='42501'; END IF;
  IF em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'بريد غير صالح'; END IF;
  IF p_full_name IS NULL OR char_length(btrim(p_full_name)) < 2 THEN RAISE EXCEPTION 'الاسم مطلوب'; END IF;
  IF p_department_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.departments WHERE id = p_department_id AND status='active') THEN RAISE EXCEPTION 'القسم غير موجود أو مؤرشف'; END IF;
  IF p_role_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.staff_roles WHERE id = p_role_id AND status='active') THEN RAISE EXCEPTION 'الدور غير موجود أو مؤرشف'; END IF;
  UPDATE public.staff_invitations SET status='expired', updated_at=now() WHERE email = em AND status='pending' AND expires_at < now();
  IF EXISTS (SELECT 1 FROM public.staff_invitations WHERE email = em AND status='pending') THEN RAISE EXCEPTION 'توجد دعوة معلقة لهذا البريد'; END IF;
  SELECT id INTO u FROM auth.users WHERE lower(email) = em;
  IF u IS NOT NULL THEN RAISE EXCEPTION 'يوجد حساب بهذا البريد؛ لا يُحوَّل حساب موجود (تاجر أو غيره) إلى موظف تلقائياً' USING ERRCODE='23505'; END IF;
  INSERT INTO public.staff_invitations(email, full_name, title, department_id, role_id, invited_by) VALUES (em, btrim(p_full_name), left(p_title,120), p_department_id, p_role_id, p_actor) RETURNING id INTO v_id;
  PERFORM public.zahla_audit_insert(p_actor, 'staff_invitation_started', 'staff_invitation', v_id, 'بدء دعوة موظف', NULL, jsonb_build_object('email', em, 'department_id', p_department_id, 'role_id', p_role_id));
  RETURN jsonb_build_object('ok', true, 'invitation_id', v_id);
END $$;

CREATE OR REPLACE FUNCTION public.staff_invitation_complete(p_invitation_id uuid, p_auth_user_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE i public.staff_invitations%ROWTYPE; a_id uuid; u record;
BEGIN
  SELECT * INTO i FROM public.staff_invitations WHERE id = p_invitation_id FOR UPDATE;
  IF NOT FOUND OR i.status <> 'pending' OR i.expires_at < now() OR i.admin_id IS NOT NULL THEN RAISE EXCEPTION 'الدعوة غير صالحة (ملغاة أو منتهية أو مستخدمة)'; END IF;
  IF NOT public.zahla_is_active_super_admin(i.invited_by) THEN RAISE EXCEPTION 'الـ Super Admin الذي بدأ الدعوة لم يعد نشطاً؛ تُفشَل الدعوة'; END IF;
  SELECT id, email, created_at, last_sign_in_at, raw_app_meta_data INTO u FROM auth.users WHERE id = p_auth_user_id;
  -- ربط الحساب بهذه الدعوة بعينها: app_metadata.zahla_invitation_id يضعه الخادم بمفتاح الخدمة بعد إنشاء الحساب (لا يعدّله المستخدم)، وليس مجرد تطابق البريد
  IF NOT FOUND OR lower(u.email) <> i.email OR (u.raw_app_meta_data->>'zahla_invitation_id') IS DISTINCT FROM i.id::text
     OR u.created_at < i.invited_at - interval '2 minutes' THEN RAISE EXCEPTION 'حساب Auth غير مرتبط بهذه الدعوة'; END IF;
  -- حساب تاجر أُنشئ بالتزامن (أو له نشاط سابق) لا يُحوَّل: لا دخول سابق ولا متجر ولا حركات نقاط ولا Super Admin
  IF u.last_sign_in_at IS NOT NULL OR EXISTS (SELECT 1 FROM public.shops WHERE owner_id = p_auth_user_id)
     OR EXISTS (SELECT 1 FROM public.point_transactions WHERE user_id = p_auth_user_id)
     OR EXISTS (SELECT 1 FROM public.profiles WHERE id = p_auth_user_id AND coalesce(is_super_admin,false)) THEN
    RAISE EXCEPTION 'الحساب له نشاط سابق أو صفة أخرى؛ لا يُحوَّل إلى موظف تلقائياً'; END IF;
  IF EXISTS (SELECT 1 FROM public.admins WHERE user_id = p_auth_user_id) THEN RAISE EXCEPTION 'المستخدم موظف مسبقاً'; END IF;
  INSERT INTO public.admins(user_id, department_id, full_name, title, status, role_id, invited_at, status_changed_at, status_changed_by)
  VALUES (p_auth_user_id, i.department_id, i.full_name, i.title, 'invited', i.role_id, now(), now(), i.invited_by) RETURNING id INTO a_id;
  UPDATE public.staff_invitations SET admin_id = a_id, auth_user_id = p_auth_user_id, updated_at = now() WHERE id = i.id;
  PERFORM public.zahla_audit_insert(i.invited_by, 'staff_invitation_sent', 'staff_invitation', i.id, 'إرسال دعوة موظف', NULL, jsonb_build_object('email', i.email, 'admin_id', a_id));
  RETURN jsonb_build_object('ok', true, 'admin_id', a_id);
END $$;

CREATE OR REPLACE FUNCTION public.staff_invitation_fail(p_invitation_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ BEGIN
  UPDATE public.staff_invitations SET status='failed', updated_at=now() WHERE id = p_invitation_id AND status='pending' AND admin_id IS NULL;
  RETURN jsonb_build_object('ok', FOUND);
END $$;

CREATE OR REPLACE FUNCTION public.staff_invitation_mark_accepted(p_auth_user_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE i public.staff_invitations%ROWTYPE;
BEGIN
  SELECT * INTO i FROM public.staff_invitations WHERE auth_user_id = p_auth_user_id AND status = 'pending' ORDER BY id FOR UPDATE;
  IF NOT FOUND OR i.expires_at < now() THEN RETURN jsonb_build_object('ok', false, 'code', 'no_valid_invitation'); END IF;
  IF NOT public.zahla_is_active_super_admin(i.invited_by) THEN RETURN jsonb_build_object('ok', false, 'code', 'inviter_inactive'); END IF;
  -- لا يُقبل ادعاء الخادم وحده: إثبات في Auth مربوط بالدعوة نفسها (ربط app_metadata + بريد مؤكَّد + كلمة مرور موضوعة + غير محظور)
  IF NOT public.zahla_invite_proof(p_auth_user_id, i.email, i.id) THEN RETURN jsonb_build_object('ok', false, 'code', 'no_proof'); END IF;
  UPDATE public.staff_invitations SET status='accepted', accepted_at=now(), updated_at=now() WHERE id = i.id;  -- لا تفعيل ولا صلاحيات؛ المهلة نفسها expires_at
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE OR REPLACE FUNCTION public.staff_invitation_cancel(p_invitation_id uuid, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); r text := public.zahla_reason(p_reason); i public.staff_invitations%ROWTYPE;
BEGIN
  SELECT * INTO i FROM public.staff_invitations WHERE id = p_invitation_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'الدعوة غير موجودة'; END IF;
  IF i.status NOT IN ('pending','accepted') THEN RAISE EXCEPTION 'لا يمكن إلغاء هذه الدعوة'; END IF;
  UPDATE public.staff_invitations SET status='cancelled', updated_at=now() WHERE id = i.id;
  IF i.admin_id IS NOT NULL THEN UPDATE public.admins SET status='archived', status_changed_at=now(), status_changed_by=v WHERE id = i.admin_id AND status='invited'; END IF;
  PERFORM public.zahla_audit_insert(v, 'staff_invitation_cancelled', 'staff_invitation', i.id, 'إلغاء دعوة', NULL, jsonb_build_object('email', i.email, 'reason', r));
  RETURN jsonb_build_object('ok', true, 'auth_user_id', i.auth_user_id); -- الخادم يحظر/يحذف مستخدم Auth غير المفعّل بعد هذا الرد
END $$;

CREATE OR REPLACE FUNCTION public.staff_invitation_prepare_resend(p_invitation_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE v uuid := public.zahla_require_sa(); i public.staff_invitations%ROWTYPE;
BEGIN
  SELECT * INTO i FROM public.staff_invitations WHERE id = p_invitation_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'الدعوة غير موجودة'; END IF;
  -- لا إحياء لدعوة منتهية (تُلغى وتبدأ دعوة جديدة)، ولا للمقبولة/الملغاة/الفاشلة
  IF i.status <> 'pending' OR i.expires_at < now() OR i.resend_count >= 5 THEN RAISE EXCEPTION 'لا يمكن إعادة الإرسال (منتهية أو غير معلّقة أو تجاوزت الحد)'; END IF;
  IF NOT public.zahla_is_active_super_admin(i.invited_by) THEN RAISE EXCEPTION 'الـ Super Admin الذي بدأ الدعوة لم يعد نشطاً؛ ألغِ الدعوة وأعد البدء'; END IF;
  UPDATE public.staff_invitations SET resend_count = resend_count + 1, expires_at = now() + interval '7 days', updated_at = now() WHERE id = i.id;
  PERFORM public.zahla_audit_insert(v, 'staff_invitation_resent', 'staff_invitation', i.id, 'إعادة إرسال دعوة', NULL, jsonb_build_object('email', i.email, 'resend_count', i.resend_count + 1));
  RETURN jsonb_build_object('ok', true, 'email', i.email);
END $$;

-- تنتهي الدعوات المعلّقة والمقبولة غير المفعّلة بعد expires_at. القفل: الدعوة ثم الموظف
CREATE OR REPLACE FUNCTION public.staff_invitations_expire() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$ DECLARE i record; n int := 0; ids jsonb := '[]'::jsonb;
BEGIN
  FOR i IN SELECT * FROM public.staff_invitations WHERE status IN ('pending','accepted') AND expires_at < now() ORDER BY id FOR UPDATE LOOP
    UPDATE public.staff_invitations SET status='expired', updated_at=now() WHERE id = i.id;
    IF i.admin_id IS NOT NULL THEN UPDATE public.admins SET status='archived', status_changed_at=now() WHERE id = i.admin_id AND status='invited'; END IF;
    IF i.auth_user_id IS NOT NULL THEN ids := ids || to_jsonb(i.auth_user_id); END IF;
    PERFORM public.zahla_audit_insert(i.invited_by, 'staff_invitation_expired', 'staff_invitation', i.id, 'انتهاء دعوة', NULL, jsonb_build_object('email', i.email, 'was', i.status));
    n := n + 1;
  END LOOP;
  RETURN jsonb_build_object('expired', n, 'auth_user_ids_to_disable', ids);
END $$;

-- تقرير الحسابات اليتيمة (قراءة فقط)
CREATE OR REPLACE FUNCTION public.staff_orphan_report() RETURNS TABLE(kind text, ref uuid, detail text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$ BEGIN
  PERFORM public.zahla_require_sa();
  RETURN QUERY SELECT 'auth_user_without_admin_row', i.id, i.email FROM public.staff_invitations i WHERE i.auth_user_id IS NOT NULL AND i.admin_id IS NULL;
  RETURN QUERY SELECT 'stuck_begin_no_auth_user', i.id, i.email FROM public.staff_invitations i WHERE i.status='pending' AND i.auth_user_id IS NULL AND i.invited_at < now() - interval '10 minutes';
  RETURN QUERY SELECT 'dead_invitation_auth_user_still_enabled', i.id, i.email FROM public.staff_invitations i JOIN auth.users u ON u.id = i.auth_user_id
     WHERE i.status IN ('failed','cancelled','expired') AND (u.banned_until IS NULL OR u.banned_until < now());
  RETURN QUERY SELECT 'invited_admin_without_valid_invitation', a.id, a.full_name FROM public.admins a WHERE a.status='invited' AND NOT EXISTS (SELECT 1 FROM public.staff_invitations i WHERE i.admin_id=a.id AND i.status IN ('pending','accepted'));
  RETURN QUERY SELECT 'invitation_expired_not_closed', i.id, i.email FROM public.staff_invitations i WHERE i.status IN ('pending','accepted') AND i.expires_at < now();
END $$;

DO $g$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['zahla_staff_assistant_may_act(uuid,uuid,text,text)','staff_invitation_begin(uuid,text,text,text,uuid,uuid)','staff_invitation_complete(uuid,uuid)','staff_invitation_fail(uuid)','staff_invitation_mark_accepted(uuid)','staff_invitations_expire()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['staff_set_assistant(uuid,text,text,text,text,uuid,text)','staff_link_assistant(uuid,uuid,text)','staff_unlink_assistant(uuid,text)','staff_set_assistant_scope(uuid,text,text,text)','staff_invitation_cancel(uuid,text)','staff_invitation_prepare_resend(uuid)','staff_orphan_report()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $g$;
COMMIT;

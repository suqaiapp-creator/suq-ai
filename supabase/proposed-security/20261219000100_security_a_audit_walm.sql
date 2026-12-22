-- ZAHLA Security Migration A — تدقيق إداري + حماية الحالة + ربط موافقات والم
-- الحالة: مقترح محلي فقط. لا يُنفَّذ على Supabase قبل موافقة منفصلة، وأولاً على zahla-test.
-- إضافي: لا يسحب صلاحية ولا يغيّر بيانات. rollback: 20261219000100_security_a_audit_walm.rollback.sql
BEGIN;

-- ───────── 0) فحص مسبق: يفشل بوضوح (ولا يطبّق شيئاً) إن اختلف المخطط عن المتوقع ─────────
DO $pre$
DECLARE r record; missing text := '';
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('activity_logs','id','uuid'),('activity_logs','user_id','uuid'),('activity_logs','shop_id','uuid'),
    ('activity_logs','action','text'),('activity_logs','entity_type','text'),('activity_logs','entity_id','uuid'),
    ('activity_logs','description','text'),('activity_logs','metadata','jsonb'),
    ('profiles','id','uuid'),('profiles','is_super_admin','boolean'),('profiles','account_status','text'),
    ('profiles','suspension_reason','text'),('profiles','suspended_at','timestamp with time zone'),
    ('profiles','suspended_by','uuid'),('profiles','updated_at','timestamp with time zone'),
    ('ai_employee_commands','id','uuid'),('ai_employee_commands','command_type','text'),
    ('ai_employee_commands','input_data','jsonb'),('ai_employee_commands','approval_status','text'),
    ('ai_employee_commands','status','text'),('ai_employee_commands','started_at','timestamp with time zone')
  ) AS t(tbl,col,typ)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema='public' AND table_name=r.tbl AND column_name=r.col AND data_type=r.typ) THEN
      missing := missing || format(' %s.%s(%s)', r.tbl, r.col, r.typ);
    END IF;
  END LOOP;
  FOR r IN SELECT * FROM (VALUES
    ('products','id'),('products','shop_id'),('products','safety_status'),('products','safety_level'),('products','safety_reason'),
    ('products','verification_status'),('products','verification_notes'),('products','locked_at'),('products','locked_by'),
    ('products','approved_by'),('products','approved_at'),('products','last_checked_at'),('products','updated_at'),
    ('product_moderation','product_id'),('product_moderation','action'),('product_moderation','status'),('product_moderation','reason'),
    ('product_moderation','level'),('product_moderation','notes'),('product_moderation','admin_id')
  ) AS t(tbl,col)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=r.tbl AND column_name=r.col) THEN
      missing := missing || format(' %s.%s', r.tbl, r.col);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE account_status IS NOT NULL AND account_status NOT IN ('active','suspended','blocked')) THEN
    RAISE EXCEPTION 'migration A preflight: توجد حالات حساب خارج active/suspended/blocked؛ لا تُطبَّق قبل مراجعتها';
  END IF;
  IF missing <> '' THEN RAISE EXCEPTION 'migration A preflight: أعمدة/أنواع مفقودة أو مختلفة:%', missing; END IF;
END $pre$;

-- ───────── 1) دوال مساعدة داخلية (لا EXECUTE للعميل) ─────────
CREATE OR REPLACE FUNCTION public.zahla_is_active_super_admin(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id AND is_super_admin = true AND account_status = 'active') $$;

CREATE OR REPLACE FUNCTION public.zahla_audit_insert(
  p_actor uuid, p_action text, p_entity_type text, p_entity_id uuid,
  p_description text, p_shop_id uuid, p_metadata jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.activity_logs(user_id, shop_id, action, entity_type, entity_id, description, metadata)
  VALUES (p_actor, p_shop_id, p_action, p_entity_type, p_entity_id, left(coalesce(p_description,''), 500),
          coalesce(p_metadata,'{}'::jsonb) || jsonb_build_object('actor_id', p_actor))
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.zahla_is_active_super_admin(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.zahla_audit_insert(uuid,text,text,uuid,text,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zahla_is_active_super_admin(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.zahla_audit_insert(uuid,text,text,uuid,text,uuid,jsonb) TO service_role;

-- ───────── 2) log_admin_activity: الفاعل = auth.uid() دائماً ─────────
CREATE OR REPLACE FUNCTION public.log_admin_activity(
  p_action text, p_entity_type text, p_entity_id uuid,
  p_description text DEFAULT NULL, p_shop_id uuid DEFAULT NULL,
  p_target_user_id uuid DEFAULT NULL, p_metadata jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_actor uuid := auth.uid(); v_meta jsonb; v_id uuid;
BEGIN
  IF v_actor IS NULL OR NOT public.zahla_is_active_super_admin(v_actor) THEN
    RAISE EXCEPTION 'متاح لحساب Super Admin نشط فقط';
  END IF;
  IF p_action IS NULL OR p_action !~ '^[A-Za-z0-9_.:-]{2,80}$' THEN RAISE EXCEPTION 'اسم الإجراء غير صالح'; END IF;
  IF p_action ~* '^(points_|admin_points_|account_status_|walm_|system_|admin_product_|moderation_|product_(approve|lock|unlock|review|violation))' THEN
    RAISE EXCEPTION 'اسم الإجراء محجوز لسجلات النظام';
  END IF;
  IF p_entity_type IS NULL OR p_entity_type !~ '^[A-Za-z0-9_.:-]{2,60}$' OR p_entity_type = 'ai_employee_chat_request' THEN
    RAISE EXCEPTION 'نوع الكيان غير صالح';
  END IF;
  v_meta := coalesce(p_metadata,'{}'::jsonb);
  IF jsonb_typeof(v_meta) <> 'object' THEN RAISE EXCEPTION 'metadata يجب أن تكون كائناً'; END IF;
  IF octet_length(v_meta::text) > 4096 THEN RAISE EXCEPTION 'metadata أكبر من الحد المسموح'; END IF;
  v_meta := (v_meta - ARRAY['actor_id','actor_role','source','target_user_id'])
            || jsonb_build_object('source','log_admin_activity')
            || CASE WHEN p_target_user_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('target_user_id', p_target_user_id) END;
  v_id := public.zahla_audit_insert(v_actor, p_action, p_entity_type, p_entity_id, p_description, p_shop_id, v_meta);
  RETURN jsonb_build_object('success', true, 'id', v_id);
END $$;
REVOKE ALL ON FUNCTION public.log_admin_activity(text,text,uuid,text,uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_admin_activity(text,text,uuid,text,uuid,uuid,jsonb) TO authenticated, service_role;

-- ───────── 3) set_account_status_v2: سبب إلزامي + تدقيق ذري + حماية المديرين ─────────
CREATE OR REPLACE FUNCTION public.set_account_status_v2(p_user_id uuid, p_status text, p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_actor uuid := auth.uid(); v_target public.profiles%ROWTYPE; v_reason text := btrim(coalesce(p_reason,''));
BEGIN
  IF v_actor IS NULL OR NOT public.zahla_is_active_super_admin(v_actor) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('active','suspended','blocked') THEN RAISE EXCEPTION 'حالة الحساب غير صحيحة'; END IF;
  IF char_length(v_reason) < 5 OR char_length(v_reason) > 500 THEN RAISE EXCEPTION 'السبب مطلوب (5 إلى 500 حرف)'; END IF;
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'المستخدم مطلوب'; END IF;
  IF p_user_id = v_actor THEN RAISE EXCEPTION 'لا يمكن تغيير حالة حسابك'; END IF;
  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'المستخدم غير موجود'; END IF;
  IF v_target.is_super_admin = true THEN RAISE EXCEPTION 'لا يمكن تغيير حالة حساب Super Admin من هذه الدالة'; END IF;
  IF v_target.account_status IS NOT DISTINCT FROM p_status THEN
    RETURN jsonb_build_object('success', true, 'changed', false, 'status', p_status);
  END IF;
  UPDATE public.profiles
     SET account_status = p_status,
         suspension_reason = CASE WHEN p_status='active' THEN NULL ELSE v_reason END,
         suspended_at = CASE WHEN p_status='active' THEN NULL ELSE now() END,
         suspended_by = CASE WHEN p_status='active' THEN NULL ELSE v_actor END,
         updated_at = now()
   WHERE id = p_user_id;
  PERFORM public.zahla_audit_insert(v_actor, 'account_status_changed', 'profile', p_user_id,
    'تغيير حالة الحساب: ' || coalesce(v_target.account_status,'?') || ' → ' || p_status, NULL,
    jsonb_build_object('source','set_account_status_v2','target_user_id',p_user_id,
                       'from',v_target.account_status,'to',p_status,'reason',v_reason));
  RETURN jsonb_build_object('success', true, 'changed', true, 'status', p_status);
END $$;
REVOKE ALL ON FUNCTION public.set_account_status_v2(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_account_status_v2(uuid,text,text) TO authenticated, service_role;

-- ───────── 3ب) قرار إشراف/مراجعة على منتج: تعديل المنتج + سجل الإشراف + التدقيق في معاملة واحدة ─────────
CREATE OR REPLACE FUNCTION public.admin_apply_product_decision(p_product_id uuid, p_patch jsonb, p_moderation jsonb, p_audit jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid(); v_prod public.products%ROWTYPE; v_owner uuid; v_patch jsonb; v_rec public.products; v_m public.product_moderation;
  v_row jsonb; v_aud jsonb := coalesce(p_audit,'{}'::jsonb); v_meta jsonb; v_action text; k text;
  v_allowed constant text[] := ARRAY['safety_status','safety_level','safety_reason','verification_status','verification_notes',
                                     'locked_at','locked_by','approved_by','approved_at','last_checked_at','updated_at'];
  v_ts constant text[] := ARRAY['locked_at','approved_at','last_checked_at','updated_at'];
  v_now text := to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
BEGIN
  IF v_actor IS NULL OR NOT public.zahla_is_active_super_admin(v_actor) THEN RAISE EXCEPTION 'متاح لحساب Super Admin نشط فقط'; END IF;
  IF p_product_id IS NULL OR jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR octet_length(p_patch::text) > 8192 THEN RAISE EXCEPTION 'بيانات القرار غير صالحة'; END IF;
  FOR k IN SELECT jsonb_object_keys(p_patch) LOOP
    IF NOT (k = ANY (v_allowed)) THEN RAISE EXCEPTION 'حقل غير مسموح في القرار: %', k; END IF;
  END LOOP;
  IF p_moderation IS NOT NULL AND jsonb_typeof(p_moderation) <> 'null' THEN
    IF jsonb_typeof(p_moderation) <> 'object' OR octet_length(p_moderation::text) > 4096 THEN RAISE EXCEPTION 'بيانات الإشراف غير صالحة'; END IF;
    FOR k IN SELECT jsonb_object_keys(p_moderation) LOOP
      IF NOT (k = ANY (ARRAY['action','status','reason','level','notes'])) THEN RAISE EXCEPTION 'حقل إشراف غير مسموح: %', k; END IF;
    END LOOP;
  END IF;
  v_action := v_aud->>'action';
  -- اسم إجراء التدقيق يجب أن يطابق القرار الفعلي (الحالة الناتجة) — لا يُقبل اسم من قرار آخر
  IF NOT (p_patch ? 'safety_status')
     OR NOT (v_action = ANY (CASE p_patch->>'safety_status'
        WHEN 'clear'     THEN ARRAY['admin_product_ready','moderation_approve','product_approve']
        WHEN 'review'    THEN ARRAY['admin_product_review','moderation_review','product_unlock']
        WHEN 'locked'    THEN ARRAY['admin_product_locked','moderation_lock','product_lock']
        WHEN 'violation' THEN ARRAY['admin_product_violation','moderation_violation']
        ELSE ARRAY[]::text[] END)) THEN
    RAISE EXCEPTION 'اسم إجراء التدقيق لا يطابق القرار (safety_status)';
  END IF;
  v_meta := coalesce(v_aud->'metadata','{}'::jsonb);
  IF jsonb_typeof(v_meta) <> 'object' OR octet_length(v_meta::text) > 4096 THEN RAISE EXCEPTION 'metadata التدقيق غير صالحة'; END IF;

  SELECT * INTO v_prod FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'المنتج غير موجود'; END IF;
  SELECT owner_id INTO v_owner FROM public.shops WHERE id = v_prod.shop_id;

  -- القيم الحساسة تُحسب في DB: المنفّذ والطوابع الزمنية لا تأتي من المتصفح
  v_patch := p_patch;
  FOREACH k IN ARRAY ARRAY['locked_by','approved_by'] LOOP
    IF v_patch ? k AND jsonb_typeof(v_patch->k) <> 'null' THEN v_patch := jsonb_set(v_patch, ARRAY[k], to_jsonb(v_actor::text)); END IF;
  END LOOP;
  FOREACH k IN ARRAY v_ts LOOP
    IF v_patch ? k AND jsonb_typeof(v_patch->k) <> 'null' THEN v_patch := jsonb_set(v_patch, ARRAY[k], to_jsonb(v_now)); END IF;
  END LOOP;
  v_patch := jsonb_set(v_patch, '{updated_at}', to_jsonb(v_now));
  v_rec := jsonb_populate_record(NULL::public.products, v_patch);

  UPDATE public.products AS pr SET
    safety_status       = CASE WHEN v_patch ? 'safety_status'       THEN v_rec.safety_status       ELSE pr.safety_status END,
    safety_level        = CASE WHEN v_patch ? 'safety_level'        THEN v_rec.safety_level        ELSE pr.safety_level END,
    safety_reason       = CASE WHEN v_patch ? 'safety_reason'       THEN v_rec.safety_reason       ELSE pr.safety_reason END,
    verification_status = CASE WHEN v_patch ? 'verification_status' THEN v_rec.verification_status ELSE pr.verification_status END,
    verification_notes  = CASE WHEN v_patch ? 'verification_notes'  THEN v_rec.verification_notes  ELSE pr.verification_notes END,
    locked_at           = CASE WHEN v_patch ? 'locked_at'           THEN v_rec.locked_at           ELSE pr.locked_at END,
    locked_by           = CASE WHEN v_patch ? 'locked_by'           THEN v_rec.locked_by           ELSE pr.locked_by END,
    approved_by         = CASE WHEN v_patch ? 'approved_by'         THEN v_rec.approved_by         ELSE pr.approved_by END,
    approved_at         = CASE WHEN v_patch ? 'approved_at'         THEN v_rec.approved_at         ELSE pr.approved_at END,
    last_checked_at     = CASE WHEN v_patch ? 'last_checked_at'     THEN v_rec.last_checked_at     ELSE pr.last_checked_at END,
    updated_at          = v_rec.updated_at
  WHERE pr.id = p_product_id
  RETURNING to_jsonb(pr.*) INTO v_row;

  IF p_moderation IS NOT NULL AND jsonb_typeof(p_moderation) = 'object' THEN
    v_m := jsonb_populate_record(NULL::public.product_moderation, p_moderation);
    INSERT INTO public.product_moderation(product_id, action, status, reason, level, notes, admin_id)
    VALUES (p_product_id, v_m.action, v_m.status, v_m.reason, v_m.level, v_m.notes, v_actor);
  END IF;

  PERFORM public.zahla_audit_insert(v_actor, v_action, 'product', p_product_id, v_aud->>'description', v_prod.shop_id,
    (v_meta - ARRAY['actor_id','actor_role','source','target_user_id'])
      || jsonb_build_object('source','admin_apply_product_decision','target_user_id',v_owner,
           'previous_safety_status',v_prod.safety_status,'new_safety_status',v_row->>'safety_status',
           'previous_safety_level',v_prod.safety_level,'new_safety_level',v_row->>'safety_level'));
  RETURN jsonb_build_object('success', true, 'product', v_row);
END $$;
REVOKE ALL ON FUNCTION public.admin_apply_product_decision(uuid,jsonb,jsonb,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_apply_product_decision(uuid,jsonb,jsonb,jsonb) TO authenticated, service_role;

-- ───────── 4) ثبات activity_logs (إلحاق فقط) ─────────
-- يسمح فقط بما تفعله علاقات FK الفعلية (تقرير zahla-test):
--   activity_logs.user_id/shop_id  ON DELETE SET NULL  → تحويل العمود إلى NULL فقط، بعد اختفاء الأب فعلاً، وبقية السجل كما هو.
--   point_transactions.shop_id     ON DELETE SET NULL  → كذلك.
--   point_transactions.user_id     ON DELETE CASCADE   → حذف الصف فقط ضمن حذف المستخدم الأب فعلاً (سياسة الاحتفاظ بالسجلات المالية مقترحة بشكل مستقل).
-- أي UPDATE/DELETE/TRUNCATE آخر مرفوض، وعمق trigger وحده لا يكفي.
CREATE OR REPLACE FUNCTION public.zahla_block_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_kind text := coalesce(TG_ARGV[0], 'activity'); v_old jsonb; v_new jsonb;
BEGIN
  IF TG_OP = 'UPDATE' AND pg_trigger_depth() > 1 THEN
    v_old := to_jsonb(OLD) - 'user_id' - 'shop_id'; v_new := to_jsonb(NEW) - 'user_id' - 'shop_id';
    IF v_old = v_new
       AND (NEW.user_id IS NOT DISTINCT FROM OLD.user_id
            OR (v_kind = 'activity' AND OLD.user_id IS NOT NULL AND NEW.user_id IS NULL
                AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.user_id)))
       AND (NEW.shop_id IS NOT DISTINCT FROM OLD.shop_id
            OR (OLD.shop_id IS NOT NULL AND NEW.shop_id IS NULL
                AND NOT EXISTS (SELECT 1 FROM public.shops sh WHERE sh.id = OLD.shop_id))) THEN
      RETURN NEW;
    END IF;
  ELSIF TG_OP = 'DELETE' AND v_kind = 'ledger' AND pg_trigger_depth() > 1
        AND OLD.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.user_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'السجل للإلحاق فقط: % على % ممنوع', TG_OP, TG_TABLE_NAME USING ERRCODE = '42501';
END $$;
REVOKE ALL ON FUNCTION public.zahla_block_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zahla_activity_logs_append_only ON public.activity_logs;
CREATE TRIGGER zahla_activity_logs_append_only BEFORE UPDATE OR DELETE ON public.activity_logs
  FOR EACH ROW EXECUTE FUNCTION public.zahla_block_mutation();
DROP TRIGGER IF EXISTS zahla_activity_logs_no_truncate ON public.activity_logs;
CREATE TRIGGER zahla_activity_logs_no_truncate BEFORE TRUNCATE ON public.activity_logs
  FOR EACH STATEMENT EXECUTE FUNCTION public.zahla_block_mutation();

-- ───────── 5) ربط موافقات والم بالمحتوى ─────────
-- بصمة السياق المعروض للمعتمِد: تُحسب في DB من قيم bound_* ولا تُقبل من العميل إلا للمطابقة.
CREATE OR REPLACE FUNCTION public.zahla_write_context_fp(p_input jsonb, p_type text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT CASE p_type
    WHEN 'edit_files' THEN encode(sha256(convert_to(concat_ws('|','edit_file',p_input->>'bound_repo',p_input->>'bound_branch',
         p_input->>'bound_path',p_input->>'bound_base_sha',p_input->>'bound_content_sha256'),'UTF8')),'hex')
    WHEN 'rollback' THEN encode(sha256(convert_to(concat_ws('|','rollback',p_input->>'bound_repo',p_input->>'bound_branch',
         p_input->>'bound_path',p_input->>'bound_target_command_id',p_input->>'bound_operation',
         p_input->>'bound_base_sha',p_input->>'bound_restored_sha256'),'UTF8')),'hex')
  END
$$;
REVOKE ALL ON FUNCTION public.zahla_write_context_fp(jsonb,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.zahla_write_context_fp(jsonb,text) TO authenticated, service_role;

-- الإصدار القديم ثنائي الوسائط يُستبدل (لا overload ملتبس في PostgREST)
DROP FUNCTION IF EXISTS public.approve_ai_employee_command(uuid, text);
CREATE OR REPLACE FUNCTION public.approve_ai_employee_command(p_command_id uuid, p_reason text DEFAULT NULL::text, p_context_fp text DEFAULT NULL::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_command public.ai_employee_commands%rowtype; v_approval public.ai_employee_approvals%rowtype; v_user_id uuid; v_input jsonb; v_path text; v_fp text; v_now text := to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"');
BEGIN
 v_user_id:=auth.uid();
 IF v_user_id IS NULL THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=v_user_id AND is_super_admin=true AND account_status='active') THEN RAISE EXCEPTION 'هذا الإجراء متاح لحساب Super Admin نشط فقط'; END IF;
 IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'هذا الإجراء متاح لـ Super Admin فقط'; END IF;
 SELECT * INTO v_command FROM public.ai_employee_commands WHERE id=p_command_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'الأمر غير موجود'; END IF;
 IF v_command.status IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'لا يمكن اعتماد أمر غير معلق'; END IF;
 IF v_command.requires_approval IS DISTINCT FROM true THEN RAISE EXCEPTION 'هذا الأمر لا يحتاج إلى موافقة'; END IF;
 IF v_command.approval_status IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'تمت معالجة موافقة الأمر مسبقاً'; END IF;
 IF v_command.started_at IS NOT NULL OR v_command.completed_at IS NOT NULL OR v_command.execution_token IS NOT NULL OR v_command.execution_locked_at IS NOT NULL OR v_command.execution_locked_by IS NOT NULL THEN RAISE EXCEPTION 'لا يمكن اعتماد أمر بدأ تنفيذه أو تم قفله'; END IF;
 SELECT * INTO v_approval FROM public.ai_employee_approvals WHERE command_id=p_command_id ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'طلب الموافقة غير موجود'; END IF;
 IF v_approval.ai_employee_id IS DISTINCT FROM v_command.ai_employee_id THEN RAISE EXCEPTION 'طلب الموافقة لا يتطابق مع الموظف'; END IF;
 IF v_approval.status IS DISTINCT FROM 'pending' OR v_approval.decision IS NOT NULL OR v_approval.decided_at IS NOT NULL OR v_approval.decided_by IS NOT NULL THEN RAISE EXCEPTION 'طلب الموافقة تمت معالجته مسبقاً'; END IF;
 v_input := coalesce(v_command.input_data,'{}'::jsonb);
 IF v_command.command_type IN ('edit_files','rollback') THEN
  v_path := nullif(btrim(v_input->>'path'),'');
  -- سياق الكتابة كاملاً مربوط قبل الاعتماد، وبصمته هي التي ظهرت للمعتمِد (لا اعتماد لسياق مختلف عما عُرض)
  IF v_path IS NULL OR v_input->>'bound_path' IS DISTINCT FROM v_path
     OR coalesce(v_input->>'bound_repo','') !~ '^[A-Za-z0-9._-]{1,100}/[A-Za-z0-9._-]{1,100}$'
     OR coalesce(v_input->>'bound_branch','') !~ '^[A-Za-z0-9._/-]{1,100}$' OR lower(v_input->>'bound_branch') IN ('main','master')
     OR coalesce(v_input->>'bound_base_sha','') !~ '^[0-9a-f]{40}$'
     OR coalesce(nullif(v_input->>'bound_at','')::timestamptz, '-infinity') < now() - interval '60 minutes' THEN
    RAISE EXCEPTION 'لا يمكن الاعتماد قبل ربط المستودع والفرع والملف وSHA (أو انتهت صلاحية الربط: 60 دقيقة)';
  END IF;
  IF v_command.command_type = 'edit_files' THEN
    IF jsonb_typeof(v_input->'new_content') IS DISTINCT FROM 'string'
       OR v_input->>'bound_content_sha256' IS DISTINCT FROM encode(sha256(convert_to(v_input->>'new_content','UTF8')),'hex') THEN
      RAISE EXCEPTION 'بصمة المحتوى لا تطابق محتوى الأمر؛ أعد الربط';
    END IF;
  ELSE
    IF v_input->>'bound_target_command_id' IS DISTINCT FROM nullif(btrim(v_input->>'target_command_id'),'')
       OR v_input->>'bound_operation' NOT IN ('restore_file','delete_file')
       OR coalesce(v_input->>'bound_restored_sha256','') !~ '^([0-9a-f]{64}|deleted)$' THEN
      RAISE EXCEPTION 'سياق Rollback غير مكتمل أو لا يطابق الأمر المستهدف؛ أعد الربط';
    END IF;
  END IF;
  v_fp := public.zahla_write_context_fp(v_input, v_command.command_type);
  IF p_context_fp IS NULL OR p_context_fp IS DISTINCT FROM v_fp OR v_input->>'bound_context_fp' IS DISTINCT FROM v_fp THEN
    RAISE EXCEPTION 'السياق تغيّر منذ عرضه عليك (أو لم تُرسل بصمته)؛ راجع السياق من جديد ثم اعتمد';
  END IF;
  PERFORM set_config('zahla.trusted_ctx','approve',true);
  IF v_command.command_type = 'edit_files' THEN
    v_input := (v_input - ARRAY['bound_repo','bound_branch','bound_base_sha','bound_content_sha256','bound_path','bound_at','bound_context_fp'])
      || jsonb_build_object('approved_operation','edit_file','approved_path',v_path,'approved_repo',v_input->>'bound_repo',
           'approved_content_sha256', v_input->>'bound_content_sha256',
           'approved_branch', v_input->>'bound_branch','approved_base_sha', v_input->>'bound_base_sha',
           'approved_context_fp', v_fp, 'approved_by', v_user_id::text, 'approved_at', v_now);
  ELSE
    v_input := (v_input - ARRAY['bound_repo','bound_branch','bound_base_sha','bound_path','bound_at','bound_context_fp','bound_target_command_id','bound_operation','bound_restored_sha256'])
      || jsonb_build_object('approved_operation','rollback','approved_path',v_path,'approved_repo',v_input->>'bound_repo',
           'approved_branch',v_input->>'bound_branch','approved_base_sha',v_input->>'bound_base_sha',
           'approved_target_command_id',v_input->>'bound_target_command_id','approved_restore_operation',v_input->>'bound_operation',
           'approved_restored_sha256',v_input->>'bound_restored_sha256',
           'approved_context_fp', v_fp, 'approved_by', v_user_id::text, 'approved_at', v_now);
  END IF;
 END IF;
 UPDATE public.ai_employee_approvals SET status='approved',decision='approved',reason=p_reason,decided_by=v_user_id,decided_at=now(),updated_at=now() WHERE id=v_approval.id;
 UPDATE public.ai_employee_commands SET approval_status='approved',approved_by=v_user_id,approved_at=now(),input_data=v_input,updated_at=now() WHERE id=p_command_id;
 RETURN jsonb_build_object('success',true,'command_id',p_command_id,'approval_id',v_approval.id,'status','approved');
END; $function$;
REVOKE ALL ON FUNCTION public.approve_ai_employee_command(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_ai_employee_command(uuid,text,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.prepare_ai_employee_write(p_command_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_user_id uuid; v_command public.ai_employee_commands%ROWTYPE; v_input_data jsonb;
BEGIN
 v_user_id:=auth.uid(); IF v_user_id IS NULL THEN RAISE EXCEPTION 'يجب تسجيل الدخول أولاً'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=v_user_id AND is_super_admin=true AND account_status='active') THEN RAISE EXCEPTION 'هذا الإجراء متاح لحساب Super Admin نشط فقط'; END IF;
 SELECT * INTO v_command FROM public.ai_employee_commands WHERE id=p_command_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'الأمر غير موجود'; END IF;
 IF v_command.command_type IS DISTINCT FROM 'edit_files' THEN RAISE EXCEPTION 'هذا الإجراء مخصص لتعديل الملفات'; END IF;
 IF v_command.status IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'الأمر ليس في حالة الانتظار'; END IF;
 IF v_command.requires_approval IS DISTINCT FROM true OR v_command.approval_status IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'يجب اعتماد الأمر أولاً'; END IF;
 IF v_command.execution_token IS NOT NULL OR v_command.execution_locked_at IS NOT NULL OR v_command.execution_locked_by IS NOT NULL OR v_command.started_at IS NOT NULL OR v_command.completed_at IS NOT NULL THEN RAISE EXCEPTION 'الأمر سبق بدء تنفيذه أو قفله'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ai_employee_approvals WHERE command_id=p_command_id AND ai_employee_id=v_command.ai_employee_id AND status='approved' AND decision='approved' AND decided_by IS NOT NULL AND decided_at IS NOT NULL) THEN RAISE EXCEPTION 'سجل الاعتماد غير صالح'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ai_employees WHERE id=v_command.ai_employee_id AND status='active') THEN RAISE EXCEPTION 'موظف AI غير نشط'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ai_employee_capabilities WHERE ai_employee_id=v_command.ai_employee_id AND capability_key='edit_files' AND enabled=true) THEN RAISE EXCEPTION 'صلاحية تعديل الملفات غير مفعلة'; END IF;
 IF jsonb_typeof(v_command.input_data) IS DISTINCT FROM 'object' OR nullif(btrim(v_command.input_data->>'path'),'') IS NULL OR jsonb_typeof(v_command.input_data->'new_content') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'بيانات التعديل غير صالحة'; END IF;
 -- التحقق من أن الاعتماد حمل السياق كاملاً ويطابق المحتوى الحالي (أوامر اعتُمدت قبل هذا الربط تُرفض: أنشئ أمراً جديداً)
 IF v_command.input_data->>'approved_operation' IS DISTINCT FROM 'edit_file'
    OR v_command.input_data->>'approved_path' IS DISTINCT FROM btrim(v_command.input_data->>'path')
    OR v_command.input_data->>'approved_content_sha256' IS DISTINCT FROM encode(sha256(convert_to(v_command.input_data->>'new_content','UTF8')),'hex')
    OR coalesce(v_command.input_data->>'approved_repo','') !~ '^[A-Za-z0-9._-]{1,100}/[A-Za-z0-9._-]{1,100}$'
    OR coalesce(v_command.input_data->>'approved_branch','') !~ '^[A-Za-z0-9._/-]{1,100}$'
    OR lower(v_command.input_data->>'approved_branch') IN ('main','master')
    OR coalesce(v_command.input_data->>'approved_base_sha','') !~ '^[0-9a-f]{40}$'
 THEN RAISE EXCEPTION 'الأمر لا يحمل ربط اعتماد كاملاً مطابقاً للمحتوى؛ أنشئ أمراً جديداً واعتمده'; END IF;
 v_input_data:=v_command.input_data||jsonb_build_object('dry_run',false,'edit_mode','write','confirm_write',true);
 UPDATE public.ai_employee_commands SET input_data=v_input_data,updated_at=now() WHERE id=p_command_id;
 RETURN jsonb_build_object('success',true,'prepared',true,'command_id',p_command_id,'status','pending');
END; $function$;

-- ربط سياق التعديل **قبل** الاعتماد: service_role فقط (SECURITY INVOKER عمداً). يعيد بصمة السياق لعرضها على المعتمِد.
CREATE OR REPLACE FUNCTION public.bind_ai_employee_write_context(
  p_command_id uuid, p_user_id uuid, p_branch text, p_base_sha text, p_content_sha256 text, p_repo text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE v_command public.ai_employee_commands%ROWTYPE; v_in jsonb; v_calc text; v_path text; v_fp text;
BEGIN
  IF current_user <> 'service_role' THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  IF p_user_id IS NULL OR NOT public.zahla_is_active_super_admin(p_user_id) THEN RAISE EXCEPTION 'يتطلب Super Admin نشطاً'; END IF;
  IF p_repo IS NULL OR p_repo !~ '^[A-Za-z0-9._-]{1,100}/[A-Za-z0-9._-]{1,100}$' THEN RAISE EXCEPTION 'مستودع غير صالح'; END IF;
  IF p_branch IS NULL OR p_branch !~ '^[A-Za-z0-9._/-]{1,100}$' OR lower(p_branch) IN ('main','master') THEN RAISE EXCEPTION 'فرع غير صالح'; END IF;
  IF p_base_sha IS NULL OR p_base_sha !~ '^[0-9a-f]{40}$' THEN RAISE EXCEPTION 'SHA غير صالح'; END IF;
  SELECT * INTO v_command FROM public.ai_employee_commands WHERE id = p_command_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الأمر غير موجود'; END IF;
  IF v_command.command_type IS DISTINCT FROM 'edit_files' OR v_command.approval_status IS DISTINCT FROM 'pending'
     OR v_command.status IS DISTINCT FROM 'pending' OR v_command.started_at IS NOT NULL THEN
    RAISE EXCEPTION 'الأمر غير مؤهل للربط (يجب أن يكون معلقاً وغير معتمد)';
  END IF;
  v_in := v_command.input_data; v_path := nullif(btrim(v_in->>'path'),'');
  IF v_path IS NULL OR jsonb_typeof(v_in->'new_content') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'بيانات التعديل غير صالحة'; END IF;
  v_calc := encode(sha256(convert_to(v_in->>'new_content','UTF8')),'hex');
  IF p_content_sha256 IS DISTINCT FROM v_calc THEN RAISE EXCEPTION 'بصمة المحتوى لا تطابق محتوى الأمر'; END IF;
  v_in := v_in || jsonb_build_object('bound_repo', p_repo, 'bound_branch', p_branch, 'bound_base_sha', p_base_sha,
                  'bound_content_sha256', v_calc, 'bound_path', v_path,
                  'bound_at', to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  v_fp := public.zahla_write_context_fp(v_in, 'edit_files');
  PERFORM set_config('zahla.trusted_ctx','bind',true);
  UPDATE public.ai_employee_commands SET input_data = v_in || jsonb_build_object('bound_context_fp', v_fp), updated_at = now() WHERE id = p_command_id;
  RETURN jsonb_build_object('success', true, 'bound', true, 'context_fp', v_fp);
END $$;
REVOKE ALL ON FUNCTION public.bind_ai_employee_write_context(uuid,uuid,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bind_ai_employee_write_context(uuid,uuid,text,text,text,text) TO service_role;

-- ربط سياق Rollback قبل الاعتماد: المستودع/الفرع/الملف/الأمر المستهدف/العملية/SHA الحالي/بصمة النسخة المسترجعة.
-- تُشتق العملية وبصمة النسخة المسترجعة من لقطة الأمر المستهدف داخل DB (لا من العميل).
CREATE OR REPLACE FUNCTION public.bind_ai_employee_rollback_context(
  p_command_id uuid, p_user_id uuid, p_repo text, p_branch text, p_base_sha text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE v_command public.ai_employee_commands%ROWTYPE; v_target public.ai_employee_commands%ROWTYPE; v_in jsonb; v_path text;
        v_tid uuid; v_snap jsonb; v_op text; v_restored text; v_orig_branch text; v_fp text;
BEGIN
  IF current_user <> 'service_role' THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  IF p_user_id IS NULL OR NOT public.zahla_is_active_super_admin(p_user_id) THEN RAISE EXCEPTION 'يتطلب Super Admin نشطاً'; END IF;
  IF p_repo IS NULL OR p_repo !~ '^[A-Za-z0-9._-]{1,100}/[A-Za-z0-9._-]{1,100}$' THEN RAISE EXCEPTION 'مستودع غير صالح'; END IF;
  IF p_branch IS NULL OR p_branch !~ '^[A-Za-z0-9._/-]{1,100}$' OR lower(p_branch) IN ('main','master') THEN RAISE EXCEPTION 'فرع غير صالح'; END IF;
  IF p_base_sha IS NULL OR p_base_sha !~ '^[0-9a-f]{40}$' THEN RAISE EXCEPTION 'SHA غير صالح'; END IF;
  SELECT * INTO v_command FROM public.ai_employee_commands WHERE id = p_command_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الأمر غير موجود'; END IF;
  IF v_command.command_type IS DISTINCT FROM 'rollback' OR v_command.approval_status IS DISTINCT FROM 'pending'
     OR v_command.status IS DISTINCT FROM 'pending' OR v_command.started_at IS NOT NULL THEN
    RAISE EXCEPTION 'الأمر غير مؤهل للربط (يجب أن يكون rollback معلقاً وغير معتمد)';
  END IF;
  v_in := v_command.input_data; v_path := nullif(btrim(v_in->>'path'),'');
  BEGIN v_tid := nullif(btrim(v_in->>'target_command_id'),'')::uuid; EXCEPTION WHEN others THEN v_tid := NULL; END;
  IF v_path IS NULL OR v_tid IS NULL THEN RAISE EXCEPTION 'أمر Rollback لا يحدد الملف أو الأمر المستهدف'; END IF;
  SELECT * INTO v_target FROM public.ai_employee_commands WHERE id = v_tid;
  IF NOT FOUND OR v_target.command_type IS DISTINCT FROM 'edit_files' OR v_target.status IS DISTINCT FROM 'completed'
     OR v_target.ai_employee_id IS DISTINCT FROM v_command.ai_employee_id THEN
    RAISE EXCEPTION 'الأمر المستهدف غير صالح للتراجع';
  END IF;
  v_snap := v_target.output_data->'rollback';
  IF v_snap IS NULL OR (v_snap->>'available') IS DISTINCT FROM 'true' OR btrim(coalesce(v_snap->>'path','')) <> v_path THEN
    RAISE EXCEPTION 'لقطة الأمر المستهدف غير متاحة أو ملفها لا يطابق';
  END IF;
  v_orig_branch := coalesce(nullif(v_snap->>'branch',''), nullif(v_target.output_data->>'branch',''));
  IF v_orig_branch IS DISTINCT FROM p_branch THEN RAISE EXCEPTION 'فرع الأمر الأصلي لا يطابق فرع التراجع'; END IF;
  IF (v_snap->>'previous_exists') IS DISTINCT FROM 'false' THEN
    IF jsonb_typeof(v_snap->'previous_content') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'محتوى اللقطة غير موجود'; END IF;
    v_op := 'restore_file'; v_restored := encode(sha256(convert_to(v_snap->>'previous_content','UTF8')),'hex');
  ELSE
    v_op := 'delete_file'; v_restored := 'deleted';
  END IF;
  v_in := v_in || jsonb_build_object('bound_repo', p_repo, 'bound_branch', p_branch, 'bound_base_sha', p_base_sha, 'bound_path', v_path,
                  'bound_target_command_id', v_tid::text, 'bound_operation', v_op, 'bound_restored_sha256', v_restored,
                  'bound_at', to_char(now() AT TIME ZONE 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  v_fp := public.zahla_write_context_fp(v_in, 'rollback');
  PERFORM set_config('zahla.trusted_ctx','bind',true);
  UPDATE public.ai_employee_commands SET input_data = v_in || jsonb_build_object('bound_context_fp', v_fp), updated_at = now() WHERE id = p_command_id;
  RETURN jsonb_build_object('success', true, 'bound', true, 'context_fp', v_fp, 'operation', v_op, 'restored_sha256', v_restored, 'target_command_id', v_tid::text);
END $$;
REVOKE ALL ON FUNCTION public.bind_ai_employee_rollback_context(uuid,uuid,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bind_ai_employee_rollback_context(uuid,uuid,text,text,text) TO service_role;

-- حماية مفاتيح الربط والاعتماد (bound_* / approved_*): لا تُقبل من create_ai_employee_command ولا من أي تحديث عادي.
-- الكتابة المشروعة الوحيدة من دوال الربط والاعتماد (علم المعاملة zahla.trusted_ctx يضبطه الكود الموثوق فقط).
CREATE OR REPLACE FUNCTION public.zahla_guard_ai_command_input()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE v_old jsonb; v_new jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF jsonb_typeof(NEW.input_data) = 'object' THEN
      SELECT coalesce(jsonb_object_agg(key, value), '{}'::jsonb) INTO NEW.input_data
        FROM jsonb_each(NEW.input_data) WHERE key !~ '^(bound_|approved_)';
    END IF;
    RETURN NEW;
  END IF;
  IF jsonb_typeof(NEW.input_data) = 'object' AND NEW.input_data IS DISTINCT FROM OLD.input_data
     AND coalesce(current_setting('zahla.trusted_ctx', true), '') NOT IN ('bind','approve') THEN
    SELECT coalesce(jsonb_object_agg(key, value), '{}'::jsonb) INTO v_old FROM jsonb_each(coalesce(OLD.input_data,'{}'::jsonb)) WHERE key ~ '^(bound_|approved_)';
    SELECT coalesce(jsonb_object_agg(key, value), '{}'::jsonb) INTO v_new FROM jsonb_each(NEW.input_data) WHERE key ~ '^(bound_|approved_)';
    IF v_old IS DISTINCT FROM v_new THEN
      RAISE EXCEPTION 'مفاتيح الربط والاعتماد (bound_/approved_) لا تُعدَّل إلا من المسار الموثوق' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zahla_guard_ai_command_input ON public.ai_employee_commands;
CREATE TRIGGER zahla_guard_ai_command_input BEFORE INSERT OR UPDATE ON public.ai_employee_commands
  FOR EACH ROW EXECUTE FUNCTION public.zahla_guard_ai_command_input();

-- تجميد الأوامر المعتمدة: بعد الاعتماد لا يتغير في input_data إلا مفاتيح التجهيز الثلاثة (وقبل بدء التنفيذ فقط)
CREATE OR REPLACE FUNCTION public.zahla_freeze_approved_ai_command()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_open constant text[] := ARRAY['dry_run','edit_mode','confirm_write'];
BEGIN
  IF OLD.approval_status IS DISTINCT FROM 'approved' THEN RETURN NEW; END IF;
  IF NEW.command_type IS DISTINCT FROM OLD.command_type OR NEW.ai_employee_id IS DISTINCT FROM OLD.ai_employee_id
     OR NEW.approval_status IS DISTINCT FROM OLD.approval_status OR NEW.requires_approval IS DISTINCT FROM OLD.requires_approval
     OR (NEW.approved_by IS DISTINCT FROM OLD.approved_by
         AND NOT (pg_trigger_depth() > 1 AND OLD.approved_by IS NOT NULL AND NEW.approved_by IS NULL
                  AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.approved_by)))
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at THEN
    RAISE EXCEPTION 'لا يمكن تعديل أمر معتمد (النوع/الموظف/الاعتماد)' USING ERRCODE = '42501';
  END IF;
  IF OLD.command_type IN ('edit_files','rollback') AND NEW.input_data IS DISTINCT FROM OLD.input_data THEN
    IF OLD.started_at IS NOT NULL THEN RAISE EXCEPTION 'لا يمكن تعديل بيانات أمر بدأ تنفيذه' USING ERRCODE = '42501'; END IF;
    IF (NEW.input_data - v_open) IS DISTINCT FROM (OLD.input_data - v_open) THEN
      RAISE EXCEPTION 'لا يمكن تعديل بيانات أمر معتمد' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zahla_freeze_approved_ai_command ON public.ai_employee_commands;
CREATE TRIGGER zahla_freeze_approved_ai_command BEFORE UPDATE ON public.ai_employee_commands
  FOR EACH ROW EXECUTE FUNCTION public.zahla_freeze_approved_ai_command();

COMMIT;

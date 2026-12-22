-- ROLLBACK لـ Security Migration A (غير مُدمِّر: لا يحذف أي صف من activity_logs أو product_moderation أو غيرهما).
-- يعيد approve/prepare إلى نصيهما الأصليين ويُسقط الدوال/الـ triggers المضافة.
-- أوامر اعتُمدت أثناء سريان A تحتفظ بمفاتيح approved_*/bound_* داخل input_data (غير ضارة).
-- نفّذ rollback B (وC) قبل هذا الملف إن كانا مطبقين. بعد هذا الـ rollback ارجع لنسخة التطبيق السابقة (تستدعي set_account_status/الإدراج المباشر).
BEGIN;
DROP TRIGGER IF EXISTS zahla_guard_ai_command_input ON public.ai_employee_commands;
DROP FUNCTION IF EXISTS public.zahla_guard_ai_command_input();
DROP TRIGGER IF EXISTS zahla_freeze_approved_ai_command ON public.ai_employee_commands;
DROP FUNCTION IF EXISTS public.zahla_freeze_approved_ai_command();
DROP TRIGGER IF EXISTS zahla_activity_logs_append_only ON public.activity_logs;
DROP TRIGGER IF EXISTS zahla_activity_logs_no_truncate ON public.activity_logs;

DROP FUNCTION IF EXISTS public.approve_ai_employee_command(uuid,text,text);
CREATE OR REPLACE FUNCTION public.approve_ai_employee_command(p_command_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_command public.ai_employee_commands%rowtype; v_approval public.ai_employee_approvals%rowtype; v_user_id uuid;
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
 UPDATE public.ai_employee_approvals SET status='approved',decision='approved',reason=p_reason,decided_by=v_user_id,decided_at=now(),updated_at=now() WHERE id=v_approval.id;
 UPDATE public.ai_employee_commands SET approval_status='approved',approved_by=v_user_id,approved_at=now(),updated_at=now() WHERE id=p_command_id;
 RETURN jsonb_build_object('success',true,'command_id',p_command_id,'approval_id',v_approval.id,'status','approved');
END; $function$;

CREATE OR REPLACE FUNCTION public.prepare_ai_employee_write(p_command_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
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
 v_input_data:=v_command.input_data||jsonb_build_object('dry_run',false,'edit_mode','write','confirm_write',true);
 UPDATE public.ai_employee_commands SET input_data=v_input_data,updated_at=now() WHERE id=p_command_id;
 RETURN jsonb_build_object('success',true,'prepared',true,'command_id',p_command_id,'status','pending');
END; $function$;

DROP FUNCTION IF EXISTS public.bind_ai_employee_write_context(uuid,uuid,text,text,text,text);
DROP FUNCTION IF EXISTS public.bind_ai_employee_rollback_context(uuid,uuid,text,text,text);
DROP FUNCTION IF EXISTS public.zahla_write_context_fp(jsonb,text);
DROP FUNCTION IF EXISTS public.admin_apply_product_decision(uuid,jsonb,jsonb,jsonb);
DROP FUNCTION IF EXISTS public.set_account_status_v2(uuid,text,text);
DROP FUNCTION IF EXISTS public.log_admin_activity(text,text,uuid,text,uuid,uuid,jsonb);
DROP FUNCTION IF EXISTS public.zahla_block_mutation();
DROP FUNCTION IF EXISTS public.zahla_audit_insert(uuid,text,text,uuid,text,uuid,jsonb);
DROP FUNCTION IF EXISTS public.zahla_is_active_super_admin(uuid);
COMMIT;

-- BASELINE: نصوص الدوال الأصلية حرفياً من نتيجة B1-أ (CSV). تُستعمل فقط في ملفات rollback. لا تُنفَّذ الآن.

CREATE OR REPLACE FUNCTION public.admin_adjust_points(p_user_id uuid, p_amount numeric, p_action text, p_shop_id uuid DEFAULT NULL::uuid, p_description text DEFAULT NULL::text, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_balance numeric; v_new_balance numeric; v_transaction_id uuid; v_admin_id uuid; v_action text; v_amount numeric;
BEGIN
 IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'غير مصرح. هذه العملية متاحة للـ Super Admin فقط'; END IF;
 v_admin_id:=auth.uid();
 IF p_user_id IS NULL THEN RAISE EXCEPTION 'المستخدم مطلوب'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_user_id) THEN RAISE EXCEPTION 'المستخدم غير موجود'; END IF;
 v_action:=lower(trim(coalesce(p_action,'')));
 IF v_action NOT IN ('add','subtract') THEN RAISE EXCEPTION 'نوع التعديل غير صحيح'; END IF;
 v_amount:=abs(coalesce(p_amount,0));
 IF v_amount<=0 THEN RAISE EXCEPTION 'عدد النقاط يجب أن يكون أكبر من صفر'; END IF;
 INSERT INTO public.user_points(user_id,balance,total_earned,total_spent) VALUES(p_user_id,0,0,0) ON CONFLICT(user_id) DO NOTHING;
 SELECT balance INTO v_balance FROM public.user_points WHERE user_id=p_user_id FOR UPDATE;
 IF v_action='add' THEN v_new_balance:=v_balance+v_amount; ELSE
 IF v_balance<v_amount THEN RAISE EXCEPTION 'الرصيد غير كافٍ. الرصيد الحالي: % نقطة',v_balance; END IF;
 v_new_balance:=v_balance-v_amount; END IF;
 UPDATE public.user_points SET balance=v_new_balance,total_earned=CASE WHEN v_action='add' THEN total_earned+v_amount ELSE total_earned END,total_spent=CASE WHEN v_action='subtract' THEN total_spent+v_amount ELSE total_spent END,updated_at=now() WHERE user_id=p_user_id;
 INSERT INTO public.point_transactions(user_id,shop_id,type,amount,balance_before,balance_after,operation,description,reference_type,reference_id,provider,payment_status,metadata)
 VALUES(p_user_id,p_shop_id,CASE WHEN v_action='add' THEN 'credit' ELSE 'debit' END,v_amount,v_balance,v_new_balance,'admin_adjustment',coalesce(nullif(trim(p_description),''),CASE WHEN v_action='add' THEN 'إضافة نقاط بواسطة Super Admin' ELSE 'خصم نقاط بواسطة Super Admin' END),'admin_adjustment',NULL,'suq_ai_admin','completed',jsonb_build_object('source','super_admin','action',v_action,'admin_id',v_admin_id,'amount',v_amount,'balance_before',v_balance,'balance_after',v_new_balance)||coalesce(p_metadata,'{}'::jsonb)) RETURNING id INTO v_transaction_id;
 RETURN jsonb_build_object('success',true,'transaction_id',v_transaction_id,'user_id',p_user_id,'action',v_action,'amount',v_amount,'balance_before',v_balance,'balance_after',v_new_balance,'admin_id',v_admin_id);
END; $function$;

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

CREATE OR REPLACE FUNCTION public.set_account_status(p_user_id uuid, p_status text, p_reason text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 IF p_status NOT IN ('active','suspended','blocked') THEN RAISE EXCEPTION 'حالة الحساب غير صحيحة'; END IF;
 IF p_user_id=auth.uid() THEN RAISE EXCEPTION 'لا يمكن تغيير حالة حساب Super Admin الحالي'; END IF;
 UPDATE public.profiles SET account_status=p_status,suspension_reason=CASE WHEN p_status='active' THEN null ELSE nullif(trim(p_reason),'') END,suspended_at=CASE WHEN p_status='active' THEN null ELSE now() END,suspended_by=CASE WHEN p_status='active' THEN null ELSE auth.uid() END,updated_at=now() WHERE id=p_user_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'المستخدم غير موجود'; END IF;
 RETURN true;
END; $function$;

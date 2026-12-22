-- ZAHLA B5.2-A (v3) — مخطط الموظفين والأدوار والكتالوج. إضافي فقط: لا سحب صلاحيات ولا تعديل على الدوال الحالية
-- rollback غير مدمّر: 20261222000100_b52_a_schema.rollback.sql
BEGIN;
DO $pre$ DECLARE bad text; cd record; BEGIN
  IF to_regprocedure('public.zahla_is_active_super_admin(uuid)') IS NULL OR to_regprocedure('public.zahla_is_active_staff_admin(uuid)') IS NULL
     OR to_regprocedure('public.zahla_audit_insert(uuid,text,text,uuid,text,uuid,jsonb)') IS NULL THEN RAISE EXCEPTION 'B5.2-A: طبّق A وB الأمنيتين أولاً'; END IF;
  -- لا شيء من كائنات B5.2 موجود مسبقاً: لا CREATE OR REPLACE ولا ADD COLUMN IF NOT EXISTS على شيء قائم، ولا يحذف Rollback غير ما أنشأناه
  SELECT string_agg(x, ', ') INTO bad FROM (
    SELECT 'table '||t AS x FROM unnest(array['staff_permission_catalog','staff_roles','staff_role_permissions','staff_permission_overrides','staff_permission_history','staff_invitations']) t WHERE to_regclass('public.'||t) IS NOT NULL
    UNION ALL SELECT 'function '||p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY(array['staff_permission','staff_assert_direct','staff_my_permissions','staff_effective_permissions','staff_upsert_role','staff_set_role_status','staff_set_role_permission','staff_set_override','staff_assign_role','staff_update_profile','staff_set_status','staff_restore_overrides','staff_revoked_overrides','staff_activate','staff_upsert_department','staff_set_department_status','zahla_require_sa','zahla_reason','zahla_staff_mode','zahla_invite_proof','zahla_walm_id','zahla_ai_scope_guard','staff_set_assistant','staff_link_assistant','staff_unlink_assistant','staff_set_assistant_scope','zahla_staff_assistant_may_act','staff_invitation_begin','staff_invitation_complete','staff_invitation_fail','staff_invitation_mark_accepted','staff_invitation_cancel','staff_invitation_prepare_resend','staff_invitations_expire','staff_orphan_report'])
    UNION ALL SELECT 'column admins.'||c FROM unnest(array['role_id','invited_at','activated_at','status_changed_at','status_changed_by']) c WHERE EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='admins' AND column_name=c)
    UNION ALL SELECT 'column ai_employees.'||c FROM unnest(array['assistant_scope','scope_set_by','scope_set_at']) c WHERE EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='ai_employees' AND column_name=c)
    UNION ALL SELECT 'constraint '||conname FROM pg_constraint WHERE conname IN ('b52_ai_employees_scope_chk','b52_departments_status_chk')
    UNION ALL SELECT 'index '||indexname FROM pg_indexes WHERE schemaname='public' AND indexname IN ('staff_roles_name_uq','staff_invitations_pending_email_uq','staff_invitations_auth_user_uq')
    UNION ALL SELECT 'trigger '||tgname FROM pg_trigger WHERE tgname = 'zahla_ai_scope_guard' AND NOT tgisinternal
  ) q;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'B5.2-A: كائنات بهذه الأسماء موجودة مسبقاً ولن تُستبدل: %', bad; END IF;
  IF EXISTS (SELECT 1 FROM public.admins GROUP BY user_id HAVING count(*)>1) THEN RAISE EXCEPTION 'B5.2-A: تكرار user_id في admins'; END IF;
  -- أعمدة departments الحالية مطلوبة (أكّدها Preflight) ولا تُضاف هنا
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='departments' AND column_name='status')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='departments' AND column_name='description') THEN RAISE EXCEPTION 'B5.2-A: departments.status/description غير موجودين؛ راجع Preflight'; END IF;
  IF EXISTS (SELECT 1 FROM public.departments d WHERE coalesce(to_jsonb(d)->>'status','') NOT IN ('active','archived')) THEN RAISE EXCEPTION 'B5.2-A: departments.status فيها قيم غير active/archived'; END IF;
  -- أي قيد CHECK قائم على admins.status يجب أن يسمح بالقيم التي نستخدمها
  FOR cd IN SELECT conname, pg_get_constraintdef(oid) d FROM pg_constraint WHERE conrelid = 'public.admins'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%status%' LOOP
    IF cd.d NOT ILIKE '%invited%' OR cd.d NOT ILIKE '%archived%' OR cd.d NOT ILIKE '%suspended%' OR cd.d NOT ILIKE '%active%' THEN RAISE EXCEPTION 'B5.2-A: قيد % على admins.status لا يسمح بكل (active,invited,suspended,archived): %', cd.conname, cd.d; END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='auth' AND table_name='users' AND column_name='raw_app_meta_data') THEN RAISE EXCEPTION 'B5.2-A: auth.users.raw_app_meta_data مفقود'; END IF;
END $pre$;

-- كتالوج الصلاحيات المعتمد على الخادم. active = مربوطة بحاجز خادم فعلي الآن؛ planned = غير قابلة للمنح ولا للتنفيذ حتى تُرقّى بترحيل مستقل بعد ربط حاجزها
CREATE TABLE public.staff_permission_catalog (
  perm_key text NOT NULL CHECK (perm_key ~ '^[a-z]+(\.[a-z_]+)?$'),
  action text NOT NULL CHECK (action IN ('view','create','edit','delete','approve','execute')),
  sa_only boolean NOT NULL DEFAULT false,
  approval_path boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('active','planned')),
  external_source text CHECK (external_source IS NULL OR external_source = 'points'),
  PRIMARY KEY (perm_key, action));
INSERT INTO public.staff_permission_catalog(perm_key, action, sa_only, approval_path, status, external_source) VALUES
 ('merchants','view',false,false,'planned',NULL),('shops','view',false,false,'planned',NULL),('products','view',false,false,'planned',NULL),
 ('products','edit',false,false,'planned',NULL),('moderation','view',false,false,'planned',NULL),('moderation','edit',false,false,'planned',NULL),
 ('moderation','approve',false,false,'planned',NULL),('review','view',false,false,'planned',NULL),('review','approve',false,false,'planned',NULL),
 ('points.balances','view',false,false,'planned',NULL),('costs','view',false,false,'planned',NULL),('reports','view',false,false,'planned',NULL),
 ('activity','view',false,false,'planned',NULL),('policies','view',false,false,'planned',NULL),('policies','edit',false,false,'planned',NULL),
 ('templates','view',false,false,'planned',NULL),('templates','edit',false,false,'planned',NULL),('ai.assistant','view',false,false,'planned',NULL),
 ('ai.assistant','execute',false,false,'planned',NULL),('merchants.status','edit',true,false,'active',NULL),('points.add','execute',false,true,'active','points'),
 ('points.deduct','execute',false,true,'active','points'),('points.requests','view',false,false,'planned',NULL),('points.decide','approve',true,false,'active',NULL),
 ('points.prices','view',true,false,'planned',NULL),('points.prices','edit',true,false,'planned',NULL),('staff','view',true,false,'active',NULL),
 ('staff','create',true,false,'active',NULL),('staff','edit',true,false,'active',NULL),('staff','delete',true,false,'active',NULL),
 ('roles','view',true,false,'active',NULL),('roles','create',true,false,'active',NULL),('roles','edit',true,false,'active',NULL),
 ('roles','delete',true,false,'active',NULL),('permissions','edit',true,false,'active',NULL),('ai.commands','approve',true,false,'active',NULL),
 ('messages.drafts','view',false,false,'planned',NULL),('messages.drafts','create',false,false,'planned',NULL),('messages.drafts','edit',false,false,'planned',NULL),
 ('messages.approve','approve',false,false,'planned',NULL),('messages.send','execute',false,true,'planned',NULL),('messages.audiences','view',false,false,'planned',NULL),
 ('messages.audiences','create',false,false,'planned',NULL),('messages.audiences','edit',false,false,'planned',NULL);

-- حماية الكتالوج داخل معاملة A1 نفسها: لا يبقى الجدول مكشوفاً إذا لم تُنفَّذ A2
ALTER TABLE public.staff_permission_catalog ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_permission_catalog FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.staff_permission_catalog TO authenticated;
GRANT ALL ON public.staff_permission_catalog TO service_role;
CREATE POLICY staff_permission_catalog_sa_select ON public.staff_permission_catalog FOR SELECT TO authenticated USING (public.is_super_admin());

CREATE TABLE public.staff_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  description text CHECK (description IS NULL OR char_length(description) <= 500),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_by uuid, updated_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX staff_roles_name_uq ON public.staff_roles (lower(btrim(name)));

CREATE TABLE public.staff_role_permissions (
  role_id uuid NOT NULL REFERENCES public.staff_roles(id), perm_key text NOT NULL, action text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('approval','direct')),
  set_by uuid, set_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, perm_key, action),
  FOREIGN KEY (perm_key, action) REFERENCES public.staff_permission_catalog(perm_key, action));

-- التخصيص الفردي. عند الإيقاف/الأرشفة لا يُحذف: يُوسَم revoked_at فيتوقف أثره ويبقى للتدقيق، ولا يعود إلا بقرار صريح (staff_restore_overrides)
CREATE TABLE public.staff_permission_overrides (
  admin_id uuid NOT NULL REFERENCES public.admins(id), perm_key text NOT NULL, action text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('denied','approval','direct')),
  set_by uuid, set_at timestamptz NOT NULL DEFAULT now(), reason text,
  revoked_at timestamptz, revoked_by uuid, revoke_reason text,
  PRIMARY KEY (admin_id, perm_key, action),
  FOREIGN KEY (perm_key, action) REFERENCES public.staff_permission_catalog(perm_key, action));

-- سجل تاريخي للصلاحيات المسحوبة (لقطة قبل السحب) لأغراض التدقيق واتخاذ قرار الاستعادة
CREATE TABLE public.staff_permission_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES public.admins(id), event text NOT NULL,
  snapshot jsonb NOT NULL, reason text, actor uuid, created_at timestamptz NOT NULL DEFAULT now());

-- الدعوات: بلا كلمات مرور ولا رموز دعوة. الرمز يبقى عند Supabase Auth فقط
CREATE TABLE public.staff_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = lower(btrim(email)) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  full_name text, title text, department_id uuid, role_id uuid REFERENCES public.staff_roles(id),
  admin_id uuid REFERENCES public.admins(id), auth_user_id uuid,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','activated','expired','cancelled','failed')),
  invited_by uuid NOT NULL, invited_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  accepted_at timestamptz, resend_count int NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX staff_invitations_pending_email_uq ON public.staff_invitations (email) WHERE status = 'pending';
CREATE UNIQUE INDEX staff_invitations_auth_user_uq ON public.staff_invitations (auth_user_id) WHERE auth_user_id IS NOT NULL AND status IN ('pending','accepted','activated');

ALTER TABLE public.admins ADD COLUMN role_id uuid REFERENCES public.staff_roles(id);
ALTER TABLE public.admins ADD COLUMN invited_at timestamptz;
ALTER TABLE public.admins ADD COLUMN activated_at timestamptz;
ALTER TABLE public.admins ADD COLUMN status_changed_at timestamptz;
ALTER TABLE public.admins ADD COLUMN status_changed_by uuid;
ALTER TABLE public.ai_employees ADD COLUMN assistant_scope text NOT NULL DEFAULT 'staff';
ALTER TABLE public.ai_employees ADD COLUMN scope_set_by uuid;
ALTER TABLE public.ai_employees ADD COLUMN scope_set_at timestamptz;
ALTER TABLE public.ai_employees ADD CONSTRAINT b52_ai_employees_scope_chk CHECK (assistant_scope IN ('staff','senior') AND (assistant_scope <> 'senior' OR admin_id IS NULL));
ALTER TABLE public.departments ADD CONSTRAINT b52_departments_status_chk CHECK (status IN ('active','archived'));

-- حارس نطاق المساعد. لا يعتمد على علم محلي (custom GUC) وحده: أي جلسة تستطيع ضبطه. يُسمح بالتغيير فقط إذا كان العلم مفعّلاً وكان المنفّذ الفعلي (current_user) هو مالك دالة staff_set_assistant_scope المعتمدة وعمق الـ trigger 1؛
-- فيُرفض authenticated وanon وservice_role حتى لو ضبطوا العلم. الدالة ليست SECURITY DEFINER فيعكس current_user المنفّذ الحقيقي.
CREATE OR REPLACE FUNCTION public.zahla_ai_scope_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$ DECLARE v_owner name; BEGIN
  SELECT pg_get_userbyid(p.proowner) INTO v_owner FROM pg_proc p WHERE p.oid = to_regprocedure('public.staff_set_assistant_scope(uuid,text,text,text)');
  IF coalesce(current_setting('zahla.scope_change', true), '') = 'on' AND v_owner IS NOT NULL AND current_user = v_owner AND pg_trigger_depth() = 1 THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.assistant_scope IS DISTINCT FROM 'staff' OR NEW.scope_set_by IS NOT NULL OR NEW.scope_set_at IS NOT NULL THEN RAISE EXCEPTION 'نطاق المساعد لا يُحدَّد إلا عبر staff_set_assistant_scope' USING ERRCODE='42501'; END IF;
  ELSIF NEW.assistant_scope IS DISTINCT FROM OLD.assistant_scope OR NEW.scope_set_by IS DISTINCT FROM OLD.scope_set_by OR NEW.scope_set_at IS DISTINCT FROM OLD.scope_set_at THEN
    RAISE EXCEPTION 'نطاق المساعد لا يُغيَّر إلا عبر staff_set_assistant_scope' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.zahla_ai_scope_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zahla_ai_scope_guard() TO service_role;
CREATE TRIGGER zahla_ai_scope_guard BEFORE INSERT OR UPDATE ON public.ai_employees FOR EACH ROW EXECUTE FUNCTION public.zahla_ai_scope_guard();

DO $r$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['staff_roles','staff_role_permissions','staff_permission_overrides','staff_permission_history','staff_invitations'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_super_admin())', t||'_sa_select', t);
  END LOOP;
END $r$;
COMMIT;

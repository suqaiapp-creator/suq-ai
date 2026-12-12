-- ============================================================================
-- ZAHLA AI — مكتبة الأصوات (voice_catalog)
-- حالة هذا الملف: للمراجعة فقط. لم يُنفَّذ على أي قاعدة بيانات.
-- ينفَّذ يدوياً من Supabase SQL Editor بعد موافقة المالك، أولاً على قاعدة تجريبية.
--
-- ما يفعله:
--   * ينشئ 3 جداول جديدة فقط: voice_engines, voice_catalog, voice_catalog_audit
--   * ينشئ عرضاً آمناً للتاجر: voice_catalog_public
--   * ينشئ دالة مساعدة: zahla_is_super_admin()
--   * لا يعدّل ولا يحذف أي جدول أو سياسة أو دالة موجودة (profiles، النقاط، والم، إلخ).
--   * لا يمسّ جداول النقاط ولا أسعارها.
--
-- التراجع: ملف التراجع في آخر هذا الملف (معلّق).
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 0) دالة التحقق من السوبر أدمن (نفس شرط الواجهات الحالية: is_super_admin + active)
-- ---------------------------------------------------------------------------
create or replace function public.zahla_is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.is_super_admin is true
      and p.account_status = 'active'
  );
$$;
revoke all on function public.zahla_is_super_admin() from public;
grant execute on function public.zahla_is_super_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- 1) المحركات
-- ---------------------------------------------------------------------------
create table if not exists public.voice_engines (
  id               text primary key,               -- sherpa | piper-ort | nabra-ort | kokoro-ort
  name             text not null,
  runtime          text not null default 'wasm',   -- wasm | webgpu | iframe-wasm
  enabled          boolean not null default false,
  min_ram_mb       integer check (min_ram_mb is null or min_ram_mb >= 0),
  supported_browsers jsonb not null default '{}'::jsonb,   -- {"safari_ios":"untested","chrome_android":"untested","chrome_desktop":"tested"}
  code_license     text,                            -- ترخيص كود المحرك
  libs_license     text,                            -- مثل: espeak-ng GPL-3.0
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint voice_engines_id_chk check (id ~ '^[a-z0-9][a-z0-9-]{1,40}$')
);

-- ---------------------------------------------------------------------------
-- 1.5) تحقق ملفات النموذج داخل قاعدة البيانات (رابط https + حجم + SHA-256 + أدوار معروفة)
-- ---------------------------------------------------------------------------
create or replace function public.voice_files_valid(f jsonb)
returns boolean language plpgsql immutable set search_path = public, pg_temp as $$
declare el jsonb; n int := 0; roles text[] := array['model','config','voice','tokens','tashkeel','tashkeel_config','lexicon','other'];
begin
  if f is null or jsonb_typeof(f) <> 'array' then return false; end if;
  if jsonb_array_length(f) > 12 then return false; end if;
  for el in select * from jsonb_array_elements(f) loop
    n := n + 1;
    if jsonb_typeof(el) <> 'object' then return false; end if;
    if jsonb_typeof(el->'role') is distinct from 'string' or not ((el->>'role') = any(roles)) then return false; end if;
    if jsonb_typeof(el->'url') is distinct from 'string' or (el->>'url') !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?/[^[:space:]<>"'']*$' then return false; end if;
    if jsonb_typeof(el->'bytes') is distinct from 'number' or (el->>'bytes') !~ '^[0-9]+$' or (el->>'bytes')::numeric <= 0 or (el->>'bytes')::numeric > 2000000000 then return false; end if;
    if jsonb_typeof(el->'sha256') is distinct from 'string' or (el->>'sha256') !~ '^[0-9a-f]{64}$' then return false; end if;
  end loop;
  return true;
end; $$;

-- مجموع أحجام الملفات (يُستعمل في شرط الاعتماد: model_size_bytes يجب أن يطابقه)
create or replace function public.voice_files_total(f jsonb)
returns bigint language sql immutable set search_path = public, pg_temp as $$
  select coalesce(sum((e->>'bytes')::bigint),0) from jsonb_array_elements(f) e;
$$;

-- ---------------------------------------------------------------------------
-- 2) الأصوات
-- ---------------------------------------------------------------------------
create table if not exists public.voice_catalog (
  id                  uuid primary key default gen_random_uuid(),
  slug                text not null unique,
  name_ar             text not null,
  name_en             text not null,
  lang                text not null check (lang in ('ar','en')),
  dialect             text[] not null default '{}',          -- {msa} | {gulf,emirati} | {en-us}
  gender              text not null check (gender in ('female','male')),
  engine_id           text not null references public.voice_engines(id) on update cascade,
  styles              text[] not null default '{}',          -- الأساليب التي يدعمها الصوت فعلاً
  default_speed       numeric(3,2) not null default 1.00 check (default_speed between 0.5 and 1.5),
  sample_rate         integer check (sample_rate is null or sample_rate between 8000 and 48000),

  -- ملفات النموذج (تُتحقق ببصمة SHA-256 قبل التشغيل)
  -- [{"role":"model","url":"https://…","bytes":63516686,"sha256":"…64 hex…"}, …]
  files               jsonb not null default '[]'::jsonb,
  model_size_bytes    bigint not null default 0 check (model_size_bytes >= 0),
  model_version       integer not null default 1 check (model_version >= 1),  -- يزيد تلقائياً عند تغيير الملفات؛ الجهاز يعيد التنزيل ويحذف القديم
  needs_tashkeel      boolean not null default false,        -- يحتاج تشكيلاً تلقائياً (Nabra)
  sample_url          text,                                  -- عينة صوتية قصيرة للتاجر (يُحمَّل بدون تنزيل النموذج)

  -- المصدر والتراخيص
  source_url          text,
  model_license       text,
  training_data_license text,
  libs_license        text,
  license_evidence    text,                                  -- رابط/نص يثبت التحقق
  notes               text,

  -- التوافق
  supported_devices   jsonb not null default '{}'::jsonb,    -- {"ios":"untested","android":"untested","desktop":"tested"}
  supported_browsers  jsonb not null default '{}'::jsonb,
  min_ram_mb          integer check (min_ram_mb is null or min_ram_mb >= 0),
  engine_version      text,                                  -- إصدار المحرك الذي جرى عليه الاختبار (تغييره يُسقط اعتماد التوافق)
  runtime_components  jsonb not null default '{}'::jsonb,    -- {"onnxruntime-web":"1.x","espeak-ng":"…"} (تغييرها يُسقط اعتماد التوافق)

  -- الاعتماد (ثلاثة أبواب مستقلة)
  license_verified    boolean not null default false,
  license_verified_by uuid references auth.users(id),
  license_verified_at timestamptz,
  quality_approved    boolean not null default false,
  quality_approved_by uuid references auth.users(id),
  quality_approved_at timestamptz,
  tech_approved       boolean not null default false,        -- التوافق التقني (جهاز/متصفح)
  tech_approved_by    uuid references auth.users(id),
  tech_approved_at    timestamptz,

  status              text not null default 'draft' check (status in ('draft','testing','approved','retired')),
  is_active           boolean not null default false,        -- مفتاح الإيقاف الفوري
  sort_order          integer not null default 100,

  created_by          uuid references auth.users(id),
  updated_by          uuid references auth.users(id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint voice_slug_chk check (slug ~ '^[a-z0-9][a-z0-9-]{2,60}$'),
  constraint voice_files_array_chk check (jsonb_typeof(files) = 'array'),
  constraint voice_files_valid_chk check (public.voice_files_valid(files)),
  constraint voice_runtime_obj_chk check (jsonb_typeof(runtime_components) = 'object'),

  -- قاعدة النشر: لا يصبح الصوت approved ولا يظهر للتاجر إلا إذا تحققت كل الشروط
  constraint voice_publish_guard check (
    status <> 'approved' or (
      license_verified and quality_approved and tech_approved
      and jsonb_array_length(files) > 0
      and model_size_bytes > 0
      and model_size_bytes = public.voice_files_total(files)
      and coalesce(engine_version,'') <> ''
      and coalesce(model_license,'') <> ''
      and coalesce(training_data_license,'') <> ''
      and coalesce(license_evidence,'') <> ''
      and coalesce(sample_url,'') <> ''
    )
  ),
  constraint voice_active_needs_approved check (not is_active or status = 'approved')
);

create index if not exists voice_catalog_pick_idx
  on public.voice_catalog (lang, gender, sort_order)
  where status = 'approved' and is_active;

-- ---------------------------------------------------------------------------
-- 3) سجل التعديلات (إلحاق فقط)
-- ---------------------------------------------------------------------------
create table if not exists public.voice_catalog_audit (
  id         bigint generated always as identity primary key,
  voice_id   uuid,
  slug       text,
  action     text not null,                 -- insert | update | approval_reset | delete_blocked
  actor      uuid,
  changes    jsonb not null default '{}'::jsonb,   -- {"field":{"old":…,"new":…}}
  created_at timestamptz not null default now()
);
create index if not exists voice_catalog_audit_voice_idx on public.voice_catalog_audit (voice_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 4) الحارس: ختم المعتمِد، وإسقاط الاعتماد عند تغيير ما يؤثر عليه، والتدقيق
-- ---------------------------------------------------------------------------
create or replace function public.voice_catalog_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  diff jsonb := '{}'::jsonb;
  k text;
  reset_all boolean := false;    -- تغيّر ما يمس الترخيص/الملفات: يسقط كل الاعتمادات
  reset_tech boolean := false;   -- تغيّر ما يمس التوافق/المحرك/المكوّنات: يسقط اعتماد التوافق فقط
  was_approved boolean;
  -- يمس الترخيص والملفات
  watched_all text[] := array['files','model_size_bytes','engine_id','model_license','training_data_license',
                              'libs_license','license_evidence','source_url','needs_tashkeel','sample_rate'];
  -- يمس التوافق التقني
  watched_tech text[] := array['supported_devices','supported_browsers','min_ram_mb','engine_version','runtime_components'];
begin
  if tg_op = 'INSERT' then
    -- صوت جديد يبدأ دائماً غير معتمد مهما أُرسل
    new.license_verified := false; new.quality_approved := false; new.tech_approved := false;
    new.license_verified_by := null; new.license_verified_at := null;
    new.quality_approved_by := null; new.quality_approved_at := null;
    new.tech_approved_by := null;    new.tech_approved_at := null;
    new.status := 'draft'; new.is_active := false;
    new.model_version := 1;
    new.created_by := uid; new.updated_by := uid;
    insert into public.voice_catalog_audit(voice_id, slug, action, actor, changes)
      values (new.id, new.slug, 'insert', uid, to_jsonb(new) - 'files');
    return new;
  end if;

  -- UPDATE
  new.updated_at := now(); new.updated_by := uid;
  new.created_by := old.created_by; new.created_at := old.created_at;
  was_approved := old.status = 'approved';

  new.model_version := old.model_version;
  if new.files is distinct from old.files then new.model_version := old.model_version + 1; end if;

  foreach k in array watched_all loop
    if to_jsonb(new) -> k is distinct from to_jsonb(old) -> k then reset_all := true; end if;
  end loop;
  foreach k in array watched_tech loop
    if to_jsonb(new) -> k is distinct from to_jsonb(old) -> k then reset_tech := true; end if;
  end loop;

  -- (ب) ممنوع تغيير ما يؤثر على الاعتماد وقلب الاعتماد في العملية نفسها (حتى لو كان الصوت مسودة قبلها):
  --     يُغيَّر المحتوى أولاً، ثم تُراجَع النتيجة، ثم يُمنح الاعتماد في عملية لاحقة.
  if (reset_all or reset_tech) and (
       (new.license_verified and not old.license_verified)
    or (new.quality_approved and not old.quality_approved)
    or (new.tech_approved    and not old.tech_approved)
    or (new.status = 'approved' and old.status <> 'approved')
    or (new.is_active and not old.is_active)) then
    raise exception 'cannot change files/license/compatibility fields and approve in the same operation (voice %)', old.slug
      using errcode = '23514';
  end if;

  -- (د) تغيّر الملفات/الترخيص يسقط كل الاعتمادات؛ تغيّر التوافق/إصدار المحرك/المكوّنات يسقط اعتماد التوافق فقط
  if reset_all and (old.license_verified or old.quality_approved or old.tech_approved or was_approved) then
    new.license_verified := false; new.quality_approved := false; new.tech_approved := false;
    new.status := 'testing'; new.is_active := false;
    insert into public.voice_catalog_audit(voice_id, slug, action, actor, changes)
      values (old.id, old.slug, 'approval_reset', uid, jsonb_build_object('reason','license/files field changed','scope','all'));
  elsif reset_tech and (old.tech_approved or was_approved) then
    new.tech_approved := false;
    new.status := 'testing'; new.is_active := false;
    insert into public.voice_catalog_audit(voice_id, slug, action, actor, changes)
      values (old.id, old.slug, 'approval_reset', uid, jsonb_build_object('reason','compatibility/engine/runtime field changed','scope','tech'));
  end if;

  -- سحب أي اعتماد من صوت معتمد يوقفه فوراً (بدلاً من فشل القيد)
  if old.status = 'approved' and new.status = 'approved'
     and not (new.license_verified and new.quality_approved and new.tech_approved) then
    new.status := 'testing'; new.is_active := false;
  end if;

  -- (أ) هوية المعتمِد ووقته لا تُحرَّران مباشرة: تُختم عند قلب الاعتماد، وتُحفظ كما هي بعده، وتُمسح عند السحب
  if new.license_verified then
    if old.license_verified then new.license_verified_by := old.license_verified_by; new.license_verified_at := old.license_verified_at;
    else new.license_verified_by := uid; new.license_verified_at := now(); end if;
  else new.license_verified_by := null; new.license_verified_at := null; end if;
  if new.quality_approved then
    if old.quality_approved then new.quality_approved_by := old.quality_approved_by; new.quality_approved_at := old.quality_approved_at;
    else new.quality_approved_by := uid; new.quality_approved_at := now(); end if;
  else new.quality_approved_by := null; new.quality_approved_at := null; end if;
  if new.tech_approved then
    if old.tech_approved then new.tech_approved_by := old.tech_approved_by; new.tech_approved_at := old.tech_approved_at;
    else new.tech_approved_by := uid; new.tech_approved_at := now(); end if;
  else new.tech_approved_by := null; new.tech_approved_at := null; end if;

  -- سجل الفروق (بدون ملفات كاملة)
  for k in select jsonb_object_keys(to_jsonb(new)) loop
    if k not in ('updated_at','updated_by') and to_jsonb(new) -> k is distinct from to_jsonb(old) -> k then
      diff := diff || jsonb_build_object(k, jsonb_build_object('old', to_jsonb(old) -> k, 'new', to_jsonb(new) -> k));
    end if;
  end loop;
  if diff <> '{}'::jsonb then
    insert into public.voice_catalog_audit(voice_id, slug, action, actor, changes)
      values (new.id, new.slug, 'update', uid, diff);
  end if;
  return new;
end;
$$;

drop trigger if exists voice_catalog_guard_trg on public.voice_catalog;
create trigger voice_catalog_guard_trg
  before insert or update on public.voice_catalog
  for each row execute function public.voice_catalog_guard();

-- لا حذف فعلي للأصوات: التقاعد (status='retired') بدلاً منه.
-- الحذف يُلغى بـ RETURN NULL بعد تسجيل المحاولة (raise exception كان سيتراجع معه صف التدقيق نفسه).
-- النتيجة: DELETE ينجح بصفر صفوف + تحذير، وسجل 'delete_blocked' يبقى. (التاجر لا يصل أصلاً: لا سياسة delete.)
create or replace function public.voice_catalog_no_delete()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.voice_catalog_audit(voice_id, slug, action, actor, changes)
    values (old.id, old.slug, 'delete_blocked', auth.uid(), '{}'::jsonb);
  raise warning 'voice_catalog rows cannot be deleted; set status = retired (attempt logged)';
  return null;
end;
$$;
drop trigger if exists voice_catalog_no_delete_trg on public.voice_catalog;
create trigger voice_catalog_no_delete_trg before delete on public.voice_catalog
  for each row execute function public.voice_catalog_no_delete();
create or replace function public.voice_catalog_no_truncate()
returns trigger language plpgsql as $$ begin raise exception 'truncate is not allowed on voice tables'; end; $$;
drop trigger if exists voice_catalog_no_truncate_trg on public.voice_catalog;
create trigger voice_catalog_no_truncate_trg before truncate on public.voice_catalog
  for each statement execute function public.voice_catalog_no_truncate();

-- تحديث updated_at للمحركات
create or replace function public.voice_engines_touch()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end;
$$;
drop trigger if exists voice_engines_touch_trg on public.voice_engines;
create trigger voice_engines_touch_trg before update on public.voice_engines
  for each row execute function public.voice_engines_touch();

-- تغيّر مواصفات المحرك (التشغيل/الذاكرة/المتصفحات/الترخيص) يُسقط اعتماد التوافق لأصواته
create or replace function public.voice_engines_reset_voices()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.runtime is distinct from old.runtime or new.min_ram_mb is distinct from old.min_ram_mb
     or new.supported_browsers is distinct from old.supported_browsers or new.libs_license is distinct from old.libs_license
     or new.code_license is distinct from old.code_license then
    update public.voice_catalog set tech_approved = false where engine_id = new.id and tech_approved;
  end if;
  return new;
end; $$;
drop trigger if exists voice_engines_reset_voices_trg on public.voice_engines;
create trigger voice_engines_reset_voices_trg after update on public.voice_engines
  for each row execute function public.voice_engines_reset_voices();

-- ---------------------------------------------------------------------------
-- 5) RLS — السوبر أدمن فقط على الجداول الثلاثة
-- ---------------------------------------------------------------------------
alter table public.voice_engines       enable row level security;
alter table public.voice_catalog       enable row level security;
alter table public.voice_catalog_audit enable row level security;

revoke all on public.voice_engines, public.voice_catalog, public.voice_catalog_audit from anon, authenticated;
grant select, insert, update on public.voice_engines  to authenticated;
grant select, insert, update on public.voice_catalog  to authenticated;
grant select on public.voice_catalog_audit            to authenticated;

drop policy if exists voice_engines_admin_all on public.voice_engines;
drop policy if exists voice_engines_admin_select on public.voice_engines;
create policy voice_engines_admin_select on public.voice_engines for select to authenticated using (public.zahla_is_super_admin());
drop policy if exists voice_engines_admin_insert on public.voice_engines;
create policy voice_engines_admin_insert on public.voice_engines for insert to authenticated with check (public.zahla_is_super_admin());
drop policy if exists voice_engines_admin_update on public.voice_engines;
create policy voice_engines_admin_update on public.voice_engines for update to authenticated using (public.zahla_is_super_admin()) with check (public.zahla_is_super_admin());

drop policy if exists voice_catalog_admin_select on public.voice_catalog;
create policy voice_catalog_admin_select on public.voice_catalog for select to authenticated using (public.zahla_is_super_admin());
drop policy if exists voice_catalog_admin_insert on public.voice_catalog;
create policy voice_catalog_admin_insert on public.voice_catalog for insert to authenticated with check (public.zahla_is_super_admin());
drop policy if exists voice_catalog_admin_update on public.voice_catalog;
create policy voice_catalog_admin_update on public.voice_catalog for update to authenticated using (public.zahla_is_super_admin()) with check (public.zahla_is_super_admin());
-- لا سياسة delete عمداً.

drop policy if exists voice_audit_admin_select on public.voice_catalog_audit;
create policy voice_audit_admin_select on public.voice_catalog_audit for select to authenticated using (public.zahla_is_super_admin());
-- لا سياسة insert/update/delete: الكتابة من الـ trigger فقط (security definer).

-- ---------------------------------------------------------------------------
-- 6) عرض آمن للتاجر: الأصوات المعتمدة والمفعّلة فقط، وبأعمدة غير حساسة
--    (يعمل بصلاحيات مالك العرض ليتجاوز RLS، ويُرشَّح بنفسه)
-- ---------------------------------------------------------------------------
create or replace view public.voice_catalog_public
with (security_invoker = false) as
select
  v.slug, v.name_ar, v.name_en, v.lang, v.dialect, v.gender, v.engine_id,
  v.styles, v.default_speed, v.sample_rate, v.files, v.model_size_bytes, v.model_version,
  v.needs_tashkeel, v.sample_url, v.supported_devices, v.supported_browsers,
  v.min_ram_mb, v.sort_order
from public.voice_catalog v
join public.voice_engines e on e.id = v.engine_id and e.enabled
where v.status = 'approved' and v.is_active
  and v.license_verified and v.quality_approved and v.tech_approved;

revoke all on public.voice_catalog_public from anon, authenticated;
grant select on public.voice_catalog_public to authenticated;

-- ---------------------------------------------------------------------------
-- 7) بذور المحركات والأصوات — كلها مسودة وغير معتمدة وغير ظاهرة للتاجر
--    (التراخيص أدناه كما وُثّقت في docs/TTS-EVALUATION.md، ولا يوجد أي تحقق منها بعد)
-- ---------------------------------------------------------------------------
insert into public.voice_engines (id, name, runtime, enabled, min_ram_mb, code_license, libs_license, supported_browsers, notes) values
 ('sherpa',    'sherpa-onnx (WASM, iframe) — المحرك الحالي', 'iframe-wasm', true,  null, 'Apache-2.0', 'espeak-ng GPL-3.0', '{"chrome_desktop":"untested"}', 'المحرك الحالي، محفوظ كما هو ولا صوت معتمد عليه.'),
 ('piper-ort', 'Piper عبر onnxruntime-web', 'wasm', true, 1500, 'MIT', 'espeak-ng GPL-3.0; onnxruntime MIT', '{"chrome_desktop":"tested","safari_ios":"untested","chrome_android":"untested"}', null),
 ('nabra-ort', 'Nabra 7M عبر onnxruntime-web', 'wasm', true, 1500, 'Apache-2.0', 'espeak-ng GPL-3.0; onnxruntime MIT', '{"chrome_desktop":"tested","safari_ios":"untested","chrome_android":"untested"}', 'يحتاج تشكيلاً تلقائياً (ichkil، MIT).'),
 ('kokoro-ort','Kokoro-82M (خيار مستقبلي)', 'wasm', false, 3000, 'Apache-2.0', 'espeak-ng GPL-3.0', '{"chrome_desktop":"tested","safari_ios":"untested"}', 'معطّل: بيانات تدريبه تتضمن صوتاً اصطناعياً من مزودين مغلقين؛ يحتاج قراراً قانونياً. بطيء على الجوال.')
on conflict (id) do nothing;

insert into public.voice_catalog
  (slug, name_ar, name_en, lang, dialect, gender, engine_id, styles, default_speed, sample_rate,
   files, model_size_bytes, needs_tashkeel, source_url, model_license, training_data_license, libs_license, notes,
   supported_devices, supported_browsers, min_ram_mb, sort_order)
values
 ('ar-emirati-female-piper', 'إماراتي نسائي', 'Emirati (female)', 'ar', '{gulf,emirati}', 'female', 'piper-ort', '{}', 1.00, 22050,
  '[{"role":"model","url":"https://huggingface.co/vadimbelsky/arabic-emirati-female-piper/resolve/main/arabic-emirati-female-model.onnx","bytes":63516686,"sha256":"1578a9b27d01a0626227225b148179628b770607dd61bdbbc41865bd399106b1"},
    {"role":"config","url":"https://huggingface.co/vadimbelsky/arabic-emirati-female-piper/resolve/main/arabic-emirati-female-model.onnx.json","bytes":7076,"sha256":"fe31710d91b1d3f7022cc2396d34ad8e2d22cd424cd861409f8c916b86f35049"}]'::jsonb,
  63523762, false, 'https://huggingface.co/vadimbelsky/arabic-emirati-female-piper', 'MIT (بطاقة النموذج)', null, 'espeak-ng GPL-3.0',
  'بيانات التدريب غير مذكورة؛ يلزم سؤال المؤلف قبل أي تفعيل.', '{"desktop":"tested","ios":"untested","android":"untested"}', '{"chrome":"tested"}', 1500, 10),
 ('ar-msa-nabra', 'عربي فصيح', 'Arabic MSA', 'ar', '{msa}', 'female', 'nabra-ort', '{}', 1.00, 24000,
  '[{"role":"model","url":"https://huggingface.co/oddadmix/Nabra-7M-Distill-ONNX/resolve/main/onnx/model_fp16.onnx","bytes":15969086,"sha256":"cafb38ee0d39629c1e228fd7f120bb8dbec896342880f3ac8318cfc10e3f19ff"},
    {"role":"voice","url":"https://huggingface.co/oddadmix/Nabra-7M-Distill-ONNX/resolve/main/voices/af_msa.bin","bytes":522240,"sha256":"129d447a7c9bdce1d5b6cb5ecb789bbfd9f427b7775131a97dfa5638583b3b92"},
    {"role":"config","url":"https://huggingface.co/oddadmix/Nabra-7M-Distill-ONNX/resolve/main/config.json","bytes":2155,"sha256":"4e203206481813c0d3cb9e1b8c308d54c10f9e416dd6931036deb2c7e03b241e"},
    {"role":"tashkeel","url":"https://huggingface.co/ichkil/ichkil/resolve/main/model.onnx","bytes":22284311,"sha256":"9779e1aca89cebc77a9b92037b7d700c422cdf6c3774d4883f4652f641f3f705"},
    {"role":"tashkeel_config","url":"https://huggingface.co/ichkil/ichkil/resolve/main/config.json","bytes":3060,"sha256":"3d2621240e612d86cc483edeb84340f681b626b52eb992435e61b43e2b26731d"}]'::jsonb,
  38780852, true, 'https://huggingface.co/oddadmix/Nabra-7M-Distill-ONNX', 'Apache-2.0 (بطاقة النموذج)', null, 'espeak-ng GPL-3.0; ichkil MIT',
  'جنس الصوت غير موثق في البطاقة (حزمة af_msa)؛ تُراجَع بالاستماع. بيانات التدريب لم تُراجع.', '{"desktop":"tested","ios":"untested","android":"untested"}', '{"chrome":"tested"}', 1500, 20),
 ('en-us-kristin-piper', 'إنجليزي نسائي (Kristin)', 'English female (Kristin)', 'en', '{en-us}', 'female', 'piper-ort', '{}', 1.00, 22050,
  '[{"role":"model","url":"https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/kristin/medium/en_US-kristin-medium.onnx","bytes":63531379,"sha256":"5849957f929cbf720c258f8458692d6103fff2f0e3d3b19c8259474bb06a18d4"},
    {"role":"config","url":"https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/kristin/medium/en_US-kristin-medium.onnx.json","bytes":4968,"sha256":"5681426d4aead22195de70531eeeeddb46493cfaffc5764b2ea3db73428b651c"}]'::jsonb,
  63536347, false, 'https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/kristin/medium', 'MIT (piper-voices)', 'Public domain (LibriVox) حسب MODEL_CARD', 'espeak-ng GPL-3.0',
  null, '{"desktop":"tested","ios":"untested","android":"untested"}', '{"chrome":"tested"}', 1500, 30),
 ('en-us-joe-piper', 'إنجليزي رجالي (Joe)', 'English male (Joe)', 'en', '{en-us}', 'male', 'piper-ort', '{}', 1.00, 22050,
  '[{"role":"model","url":"https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/joe/medium/en_US-joe-medium.onnx","bytes":63221984,"sha256":"abf4b998e34045cbd00eaf050de2de620f81ded6eb8b85a24b022a1c2b3f08d2"},
    {"role":"config","url":"https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/joe/medium/en_US-joe-medium.onnx.json","bytes":6284,"sha256":"9b91a652090ffa8a49e36569afa9acc8ead2b3a22a950e8e6ca11914f3e85d56"}]'::jsonb,
  63228268, false, 'https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/joe/medium', 'MIT (piper-voices)', 'CC0 حسب MODEL_CARD', 'espeak-ng GPL-3.0',
  null, '{"desktop":"tested","ios":"untested","android":"untested"}', '{"chrome":"tested"}', 1500, 40)
on conflict (slug) do nothing;
update public.voice_catalog set sample_url = '/tts/samples/' || slug || '.mp3'
 where sample_url is null and slug in ('ar-emirati-female-piper','ar-msa-nabra','en-us-kristin-piper','en-us-joe-piper');
-- ملاحظة: القيود والـ trigger تضمن أن كل ما سبق يدخل بحالة draft وغير مفعّل مهما كانت القيم.

commit;

-- ============================================================================
-- التراجع (لا ينفَّذ تلقائياً):
--   drop view  if exists public.voice_catalog_public;
--   drop table if exists public.voice_catalog_audit;
--   drop table if exists public.voice_catalog;
--   drop table if exists public.voice_engines;
--   drop function if exists public.voice_catalog_guard();
--   drop function if exists public.voice_catalog_no_delete();
--   drop function if exists public.voice_catalog_no_truncate();
--   drop function if exists public.voice_engines_reset_voices();
--   drop function if exists public.voice_files_valid(jsonb);
--   drop function if exists public.voice_files_total(jsonb);
--   drop function if exists public.voice_engines_touch();
--   drop function if exists public.zahla_is_super_admin();
-- ============================================================================

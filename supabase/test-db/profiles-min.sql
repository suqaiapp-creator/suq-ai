-- ============================================================================
-- ZAHLA AI — حد أدنى لتشغيل "مكتبة الأصوات" وحدها على مشروع Supabase اختباري فارغ.
-- ⚠ للاختبار المعزول فقط. لا ينفَّذ على الإنتاج أبداً. لم يُنفَّذ بعد على أي قاعدة.
-- ⚠ هذا ليس مخطط الإنتاج: أعمدة profiles هنا هي ما يقرؤه كود مكتبة الأصوات فقط
--    (zahla_is_super_admin و/api/admin/voices). لتشغيل بقية التطبيق (متاجر/منتجات/نقاط/والم)
--    استخدم نسخة المخطط الكامل من الإنتاج (schema-only) كما في docs/VOICE-TEST-DB-BASE.md.
-- ============================================================================
create table if not exists public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  email          text,
  is_super_admin boolean not null default false,
  account_status text    not null default 'active'
);
alter table public.profiles enable row level security;
drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles for select to authenticated using (id = auth.uid());
-- بعد إنشاء مستخدمك التجريبي من Authentication → Users، اجعله سوبر أدمن (استبدل البريد):
-- insert into public.profiles(id, email, is_super_admin) select id, email, true from auth.users where email = 'YOUR-TEST-EMAIL' on conflict (id) do update set is_super_admin = true;

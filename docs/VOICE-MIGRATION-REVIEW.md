# مراجعة Migration مكتبة الأصوات

الملف: `supabase/migrations/20261206000000_voice_catalog.sql` — **لم يُنفَّذ على أي قاعدة بيانات.** ينتظر موافقتك.

## ما يضيفه (وما لا يمسّه)
يضيف فقط: دالة `zahla_is_super_admin()`، 3 جداول، عرض واحد، 4 دوال/triggers. **لا يعدّل ولا يحذف** أي جدول أو سياسة أو دالة موجودة. لا يلمس: profiles (يقرأ منه فقط داخل الدالة)، النقاط، والم، المنتجات، المتاجر.

## الجداول والأعمدة
**voice_engines** (المحركات): `id` (pk نصي), `name`, `runtime`, `enabled`, `min_ram_mb`, `supported_browsers` jsonb, `code_license`, `libs_license`, `notes`, `created_at`, `updated_at`.

**voice_catalog** (الأصوات): `id` uuid, `slug` فريد, `name_ar`, `name_en`, `lang` (ar/en), `dialect[]`, `gender`, `engine_id` (fk), `styles[]`, `default_speed`, `sample_rate`, `files` jsonb (role,url,bytes,sha256), `model_size_bytes`, **`model_version`**, `needs_tashkeel`, `sample_url`, `source_url`, `model_license`, `training_data_license`, `libs_license`, `license_evidence`, `notes`, `supported_devices`, `supported_browsers`, `min_ram_mb`, الاعتمادات الثلاثة (`license_verified`, `quality_approved`, `tech_approved` + `_by` + `_at` لكل منها)، `status` (draft/testing/approved/retired)، `is_active`، `sort_order`، `created_by/updated_by`، `created_at/updated_at`.

**voice_catalog_audit** (سجل التعديلات، إلحاق فقط): `id`, `voice_id`, `slug`, `action`, `actor`, `changes` jsonb, `created_at`.

**voice_catalog_public** (عرض للتاجر): أعمدة غير حساسة فقط من الأصوات التي: status=approved + is_active + الاعتمادات الثلاثة + محركها enabled. لا يحوي التراخيص الداخلية ولا الأدلة ولا هوية المعتمِد.

## الصلاحيات وRLS
- RLS مفعّل على الجداول الثلاثة. `anon` و`authenticated` بلا صلاحيات افتراضية (revoke all).
- السوبر أدمن (`profiles.is_super_admin = true` و`account_status = 'active'`) فقط: select/insert/update على المحركات والأصوات، وselect على السجل.
- **لا سياسة delete** ولا grant delete، وtrigger يمنع الحذف ويسجّل المحاولة (للإخفاء يُستخدم status=retired).
- السجل لا يقبل كتابة مباشرة؛ يُكتب من trigger (security definer) فقط.
- عرض التاجر: select لـ authenticated فقط؛ anon مرفوض.

## الحماية داخل قاعدة البيانات (لا تعتمد على الواجهة)
1. أي صوت جديد يدخل draft وغير مفعّل مهما أُرسل.
2. تغيير أي حقل مؤثر (الملفات، الحجم، المحرك، التراخيص، الدليل، المصدر، التشكيل، معدل العينات) **يُسقط الاعتماد ويوقف الصوت** ويسجَّل. تغيير `files` يرفع `model_version`.
3. قيد `voice_publish_guard`: لا approved إلا مع الاعتمادات الثلاثة + ملفات + حجم + ترخيص النموذج + ترخيص البيانات + دليل التحقق + عينة.
4. ختم المعتمِد والوقت تلقائياً من `auth.uid()`.

## نتائج الاختبار (PGlite = Postgres حقيقي في الذاكرة، وليس Supabase)
`tools/db-test/voice_catalog.test.mjs`: كل حالات القبول نجحت، والحالات المتوقع رفضها رُفضت (نشر بلا شروط، حذف، تلاعب بالسجل، تاجر عادي يقرأ/يكتب، anon على العرض، محرك معطّل يخفي أصواته، رفع الإصدار عند تغيير الملفات). **لم يُختبر على Supabase نفسه** (اختلافات محتملة: دور `authenticated`/`auth.uid()` محاكاة في الاختبار).

## خطة التنفيذ المقترحة (بعد موافقتك فقط)
1. أنشئ مشروع/فرع Supabase **منفصل** للـ Preview (انظر العزل أدناه). لا تبدأ بالإنتاج.
2. شغّل الملف كاملاً في SQL Editor (معاملة واحدة `begin … commit`: إما ينجح كله أو لا شيء).
3. تحقق (استعلامات القراءة فقط):
   - `select id, enabled from voice_engines;` (sherpa/piper-ort/nabra-ort مفعّلة، kokoro-ort معطّل)
   - `select slug,status,is_active from voice_catalog;` (4 مسودات، لا مفعّل)
   - `select count(*) from voice_catalog_public;` (يجب 0)
4. ادخل كتاجر عادي: `/studio` لا يجب أن يعرض أي صوت جديد. ادخل كسوبر أدمن مع `VOICE_LAB=1` على Preview: تظهر الأصوات بعلامة «تجريبي».
5. الإنتاج لاحقاً، ولا يُنفَّذ إلا بعد اعتماد الأصوات فعلياً.

## خطة Rollback
في آخر الملف (معلّقة). تُنفَّذ بالترتيب: drop view → audit → catalog → engines → الدوال. لا تؤثر على أي جدول آخر لأن لا شيء آخر يعتمد عليها. بما أن الملف معاملة واحدة، فشل التنفيذ في أي سطر لا يترك شيئاً. بعد النجاح، التراجع يحذف بيانات الكتالوج والسجل (خذ نسخة `select * from voice_catalog` قبله إن لزم). ملاحظة: `zahla_is_super_admin()` جديدة؛ إن أضفت لاحقاً استخداماً لها في migration آخر فتحقق قبل حذفها.

## عزل Preview عن الإنتاج
- لا أستطيع رؤية إعدادات Vercel/Supabase الخاصة بك، لذلك **لا أستطيع تأكيد العزل**؛ أضفت حارساً: `scripts/check-env-isolation.mjs` (مربوط بأمر build). يفشل البناء في Preview/Development إن كان `NEXT_PUBLIC_SUPABASE_URL` يشير إلى مشروع الإنتاج.
- لتفعيله: في Vercel أضف `ZAHLA_PROD_SUPABASE_REF` (الجزء قبل `.supabase.co` من رابط الإنتاج) لكل البيئات. بدونه يطبع تحذيراً فقط ولا يفشل.
- المطلوب منك: لـ Preview استخدم Supabase Branch أو مشروعاً منفصلاً بمفاتيحه (`NEXT_PUBLIC_SUPABASE_URL`, `…PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) على نطاق Preview فقط. إن كان Preview الحالي يستخدم قاعدة الإنتاج فالبناء سيتوقف بعد ضبط المتغير؛ هذا مقصود.

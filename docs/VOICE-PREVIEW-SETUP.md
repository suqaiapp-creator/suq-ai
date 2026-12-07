# إعداد بيئة Preview المعزولة (زهلة AI) — خطوة بخطوة

> لا يُنفَّذ شيء على الإنتاج. كل ما يلي على مشروع Supabase **جديد للاختبار** وبيئة Vercel **Preview** فقط.

## 1) مشروع Supabase للاختبار
1. في Supabase أنشئ مشروعاً جديداً اسمه مثلاً `zahla-test` (خطة مجانية تكفي). **لا تستخدم مشروع الإنتاج ولا Branch منه ببيانات حقيقية.**
2. انسخ: Project URL (`https://<ref>.supabase.co`)، و`anon` key، و`service_role` key — **بصيغة JWT** (Settings → API → *Legacy API keys*). الـ `<ref>` هو معرّف المشروع.
3. أنشئ الجداول الأساسية: انظر `docs/VOICE-TEST-DB-BASE.md` (للصوت وحده: `supabase/test-db/profiles-min.sql`).
4. أنشئ مستخدماً تجريبياً (Authentication → Users) واجعله سوبر أدمن بالاستعلام المعلّق في آخر `profiles-min.sql`.
5. **ملف مكتبة الأصوات** `supabase/migrations/20261206000000_voice_catalog.sql`: يُلصق ويُنفَّذ في SQL Editor **لمشروع الاختبار فقط وبعد موافقتك**. (لم يُنفَّذ بعد في أي مكان.)

## 2) متغيرات Vercel — بيئة **Preview** (وDevelopment إن استخدمتها) فقط
| المتغير | القيمة |
|---|---|
| `ZAHLA_PROD_SUPABASE_REF` | معرّف مشروع **الإنتاج** (للمقارنة فقط، ليس سراً) |
| `ZAHLA_TEST_SUPABASE_REF` | معرّف مشروع **الاختبار** |
| `NEXT_PUBLIC_SUPABASE_URL` | رابط مشروع الاختبار |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key لمشروع الاختبار (JWT) |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role لمشروع الاختبار (JWT) |
| `VOICE_LAB` | `1` |
| بقية مفاتيح التطبيق (Stripe/AI…) | قيم اختبارية؛ لا تنسخ مفاتيح الإنتاج |

في Vercel: Settings → Environment Variables → لكل متغير اختر **Preview فقط** (أزل علامة Production). وإن كانت متغيرات الإنتاج مضبوطة على "All Environments" فغيّرها إلى Production فقط **ثم** أضف نسخ Preview.

## 3) ماذا يفعل حارس العزل (`npm run build`)
- في Preview/Development يفشل البناء إن: غاب `ZAHLA_PROD_SUPABASE_REF` أو `ZAHLA_TEST_SUPABASE_REF`، أو أشار أي رابط Supabase للإنتاج أو لمشروع غير الاختبار، أو كان أي مفتاح (anon/service) يخص مشروعاً غير الاختبار (يُقرأ حقل `ref` داخل JWT)، أو غابت المفاتيح.
- مفاتيح sb_ وJWT تُثبَّت ملكيتها بفحص حي على مشروع الاختبار فقط أثناء البناء، ومرجعا المشروعين مثبّتان في الكود (يجب أن تطابقهما ZAHLA_*_REF). لا يوجد أي متغير لتجاوز الفحص. التفاصيل وخطة تدوير المفاتيح: `docs/ISOLATION-GUARD.md`.
- في الإنتاج يفشل إن كان `VOICE_LAB=1` أو أشار لمشروع الاختبار.
- البناء المحلي (بلا `VERCEL_ENV`) يحذّر فقط؛ لفرضه محلياً: `ZAHLA_STRICT_ISOLATION=1`.
- اختبار الحارس: `node tools/voice-test/isolation.test.mjs` (18 حالة).
- حدّ معروف: الحارس يتحقق مما يُحقن وقت البناء؛ لا يستطيع منع من يضيف مفتاح إنتاج يدوياً بعد البناء من لوحة Vercel (يُلتقط في البناء التالي).

## 4) رابط الاختبار
بعد دفع الفرع `zahla-final-test` يظهر رابط Preview في PR #1 → افتحه على الجهاز. سجّل الدخول بالمستخدم التجريبي. `VOICE_LAB` يفتح المختبر للسوبر أدمن فقط وليس في الإنتاج.

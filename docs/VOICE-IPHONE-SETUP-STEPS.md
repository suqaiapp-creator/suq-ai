# إنشاء مشروع Supabase تجريبي وربطه بـ Vercel Preview — من الآيفون

مبدأ ثابت: **لا بيانات مستخدمين ولا أسرار إنتاج** تُنقل. المشروع التجريبي فارغ، ومفاتيحه مختلفة عن الإنتاج. لا تنفيذ لأي migration قبل مراجعتك وموافقتك.

## أ) إنشاء مشروع Supabase جديد (Safari على الآيفون، يفضَّل "عرض سطح المكتب": زر aA ← Request Desktop Website)
1. supabase.com ← Sign in ← **New project**.
2. Organization نفسه، الاسم: `zahla-test`، Database password: **كلمة جديدة قوية مختلفة عن الإنتاج** (احفظها في مدير كلمات المرور)، Region: الأقرب لك، الخطة: Free.
3. انتظر دقيقتين حتى يجهز.
4. Project Settings ← **General**: انسخ **Reference ID** (حروف صغيرة، ~20 حرفاً). هذا `ZAHLA_TEST_SUPABASE_REF`.
5. Project Settings ← **API**: انسخ **Project URL**. ثم تبويب **Legacy API keys**: انسخ `anon` و`service_role` (صيغة JWT تبدأ بـ eyJ…). لا تستخدم مفاتيح `sb_secret_` الجديدة لأن حارس العزل لا يستطيع إثباتها.
6. أنشئ الـ Buckets لاحقاً فقط إن احتجت الاستوديو الكامل (انظر VOICE-TEST-DB-BASE.md).

## ب) معرّف مشروع الإنتاج (للمقارنة فقط)
افتح مشروع الإنتاج ← Settings ← General ← Reference ID. هذا ليس سراً؛ ولا تنسخ منه أي مفتاح.

## ج) متغيرات Vercel (Preview فقط)
1. vercel.com ← مشروع suq-ai ← Settings ← **Environment Variables**.
2. أولاً افحص المتغيرات الحالية: إن كان `NEXT_PUBLIC_SUPABASE_URL` أو المفاتيح مخصصة لـ "All Environments"، اضغط تعديل واجعلها **Production فقط** (حتى لا يرثها Preview).
3. أضف الجديدة، وفي خانة Environments اختر **Preview فقط**، وإن ظهر خيار Git Branch اكتب `zahla-final-test`:
   - `ZAHLA_PROD_SUPABASE_REF` = معرّف الإنتاج
   - `ZAHLA_TEST_SUPABASE_REF` = معرّف التجريبي
   - `NEXT_PUBLIC_SUPABASE_URL` = رابط التجريبي
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = anon التجريبي
   - `SUPABASE_SERVICE_ROLE_KEY` = service_role التجريبي (علّمه Sensitive)
   - `VOICE_LAB` = `1`
   - أي مفاتيح أخرى يحتاجها التطبيق: قيم اختبارية فقط، لا مفاتيح الإنتاج.
4. Deployments ← أحدث Preview لفرع `zahla-final-test` ← ⋯ ← **Redeploy**. إن فشل البناء برسالة `[isolation] ✗` فهذا الحارس يعمل: اقرأ السطر، صحّح المتغير، أعد النشر.

## د) التجهيز والدخول
1. جداول التطبيق: حسب VOICE-TEST-DB-BASE.md (مخطط من الإنتاج **بدون بيانات**، يتطلب جهازاً بسطر أوامر؛ إن لم يتوفر لك أخبرني ونجهز بديلاً). لتجربة صفحة الأصوات فقط: SQL Editor ← الصق محتوى `supabase/test-db/profiles-min.sql` ← Run.
2. Authentication ← Users ← Add user ← بريد تجريبي وكلمة سر (Auto confirm).
3. اجعله سوبر أدمن: SQL Editor، نفّذ السطر المعلّق في آخر profiles-min.sql بعد وضع بريدك التجريبي.
4. **ملف الأصوات (voice_catalog.sql):** لا تنفّذه الآن. بعد مراجعتك وقولك "موافق"، يُلصق كاملاً في SQL Editor للمشروع التجريبي فقط.
5. افتح رابط Preview من PR #1 على الآيفون وسجّل بالمستخدم التجريبي، ثم اتبع VOICE-DEVICE-TEST-GUIDE.md.

## هـ) تحقق أخير قبل الاختبار
- شريط عنوان Supabase يظهر Reference ID التجريبي لا الإنتاجي.
- لا بيانات في الجداول (مشروع فارغ).
- متغيرات Production في Vercel لم تتغير قيمها.

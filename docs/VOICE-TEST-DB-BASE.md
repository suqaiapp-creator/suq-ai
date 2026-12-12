# الجداول الأساسية لتشغيل التطبيق على قاعدة اختبار منفصلة

**صراحةً:** مخطط الإنتاج الأساسي (المتاجر، المنتجات، النقاط، والم…) **غير موجود داخل المستودع** (لا ملفات SQL سوى ملف الأصوات)، لذلك لا أستطيع كتابة DDL مطابق له دون تخمين. التخمين قد يكسر RLS والنقاط، فلم أفعله.

## الجداول التي يقرؤها الكود (من فحص `.from(...)` و`.rpc(...)`)
`profiles، shops، products، ad_images، ad_videos، ad_templates، ad_template_versions، marketing_contents، activity_logs، admins، user_points، point_transactions، point_operations، ai_usage، ai_tasks، ai_reports، ai_employees، ai_employee_commands، ai_employee_capabilities، ai_employee_conversations، ai_employee_messages، ai_employee_chat_requests، ai_employee_approvals، ai_employee_performance، departments، legal_policies، policy_acceptances، product_responsibility_acceptances، product_moderation`
دوال RPC: `claim_welcome_bonus، claim_ai_employee_execution، reserve/complete/fail/recover/resolve_ai_employee_chat_request، save_ai_employee_turn`
Storage buckets: `ad-images، ad-videos، shop-logos، template-previews`

## الطريقة الآمنة (يقوم بها المالك، بدون بيانات)
1. على جهازك: `supabase login` ثم `supabase link --project-ref <ref الإنتاج>` (قراءة فقط).
2. `supabase db dump --schema-only -f zahla-schema.sql` — مخطط فقط، **بلا بيانات** (الجداول، الدوال، RLS، الـ triggers).
3. افتح الملف وراجعه؛ لا يحتوي أسراراً عادةً. نفّذه في SQL Editor على **مشروع الاختبار**.
4. أنشئ الـ buckets الأربعة (خاص/عام كما في الإنتاج).
5. ثم نفّذ ملف الأصوات (بعد موافقتك).

بديل: Supabase Branching على مشروع الإنتاج ينسخ المخطط دون البيانات — لكن الفرع قد يشارك إعدادات الإنتاج، لذا أفضّل مشروعاً مستقلاً.

## للصوت وحده
`supabase/test-db/profiles-min.sql` يكفي لتجربة صفحة `/admin/voices` فقط (حد أدنى لـ `profiles`). أما الاستوديو والإعلانات فتحتاج المخطط الكامل.

# الاستوديو المتكامل (تجريبي) — فرع zahla-final-test

- الواجهة: `app/studio/TemplateStudio.js` (تبويب «الاستوديو المتكامل» في /studio؛ الكلاسيكي كما هو).
- التصميم: `lib/studio/templates` (+ `library.js` للخلفيات CC0، تراخيصها في `public/templates/cafe/library/LICENSES.md`).
- الفيديو: `exportSceneVideo` + خيار `renderer` مخصص (إضافة فقط). الصوت: `VoicePanel` (+ `windows`, `voiceOpts`, فلتر ذكر/أنثى، عينة Audar).
- Audar: `/api/studio/audar` (وضع المختبر فقط) ← `tools/audar-cpu/service.py` على جهاز مستقل. متغيرات Vercel Preview: `VOICE_LAB=1`, `AUDAR_URL`, `AUDAR_TOKEN`.
- غير معتمد تجارياً: أصوات Audar (ترخيص NeuCodec/بيانات التدريب بيد المستشار)، والخلفيات (تأكيد المصدر الأصلي).
- لا تغيير في: النقاط، قاعدة البيانات، Production، main. لم يُنفَّذ commit/push.

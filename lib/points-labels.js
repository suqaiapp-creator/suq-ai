/* ترجمة عرض فقط لعمليات النقاط عبر مفاتيح ثابتة (operation_key / operation). لا يغيّر أي بيانات في قاعدة البيانات.
   مفتاح غير معروف => يُعرض النص الأصلي من القاعدة كما هو (لا تخمين ترجمة). */
const WELCOME = ["welcome_bonus", "signup_bonus", "registration_bonus", "welcome"];
const NAME = {
  ar: { create_design: "إنشاء تصميم", edit_design: "تعديل تصميم", create_marketing: "إنشاء محتوى تسويقي", create_video_5: "إنشاء فيديو (5 ثوانٍ)", create_video_8: "إنشاء فيديو (8 ثوانٍ)", create_video_10: "إنشاء فيديو (10 ثوانٍ)", points_purchase: "شراء نقاط", publish: "النشر", complete_ad: "إكمال إعلان", welcome: "رصيد البداية" },
  en: { create_design: "Create design", edit_design: "Edit design", create_marketing: "Create marketing content", create_video_5: "Create video (5 sec)", create_video_8: "Create video (8 sec)", create_video_10: "Create video (10 sec)", points_purchase: "Points purchase", publish: "Publish", complete_ad: "Complete ad", welcome: "Welcome balance" },
};
const REASON = {
  ar: { create_design: "إنشاء تصميم إعلاني", edit_design: "تعديل تصميم إعلاني", create_marketing: "إنشاء محتوى تسويقي", create_video_5: "إنشاء فيديو", create_video_8: "إنشاء فيديو", create_video_10: "إنشاء فيديو", points_purchase: "شراء نقاط", publish: "نشر", complete_ad: "إكمال إعلان", welcome: "مكافأة التسجيل" },
  en: { create_design: "Ad design created", edit_design: "Ad design edited", create_marketing: "Marketing content created", create_video_5: "Video created", create_video_8: "Video created", create_video_10: "Video created", points_purchase: "Points purchase", publish: "Published", complete_ad: "Ad completed", welcome: "Registration bonus" },
};
const norm = (k) => { const s = String(k || "").trim().toLowerCase(); return WELCOME.includes(s) ? "welcome" : s; };
const pick = (map, lang, key) => (map[lang === "en" ? "en" : "ar"] || {})[norm(key)] || null;

/* عنوان العملية (سجل العمليات): المفتاح المعروف مترجم، وإلا اسم عام محايد (لا يُعرض المفتاح الخام) */
export const opTitle = (lang, key, generic) => pick(NAME, lang, key) || generic;
/* اسم العملية في بطاقة التكلفة: الإنجليزية عبر المفتاح، والعربية تبقى النص الأصلي من القاعدة */
export const costName = (lang, key, dbName) => (lang === "en" ? pick(NAME, "en", key) || dbName : dbName || pick(NAME, "ar", key) || "");
/* سبب العملية: العربية تعرض النص الأصلي من القاعدة؛ الإنجليزية تترجم بالمفتاح المعروف وإلا تعرض الأصل */
export const reasonText = (lang, key, dbDesc, fallback) => (lang === "en" ? pick(REASON, "en", key) || dbDesc || fallback : dbDesc || pick(REASON, "ar", key) || fallback);

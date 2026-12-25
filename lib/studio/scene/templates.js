/*
 * مكتبة قوالب زهلة (M2) — 27 قالباً (9 فئات × 3). القالب = هوية كاملة وليس لوناً:
 *   comp   : التكوين الهندسي (hero | behind | split | editorial | minimal | card | cinema)
 *   scene  : خلفية/إضاءة/خامة من مكتبة المشاهد (محلية، بلا أي مزود)
 *   badge  : شكل شارة الخصم     price : شكل السعر     cta : شكل زر الطلب
 *   footer : توزيع بيانات التواصل   feat : عرض المزايا   font : خط العناوين   caps : أحرف كبيرة للإنجليزية
 *   mood   : وسوم الهوية (للاختيار الذكي)
 * كل القوالب تدعم المقاسات الأربعة والعربية والإنجليزية. القوالب تُعرَّف كبيانات فقط ليسهل تمديدها وإعادة استخدامها في الفيديو.
 */
import { SCENES } from "./scenes.js";

export const BADGES = ["burst", "seal", "ring", "tag", "ribbon", "flag", "stamp", "pill", "diamond"];
export const PRICES = ["pill", "plain", "tag", "outline", "band"];
export const CTAS = ["pill", "square", "outline", "link", "circle", "bar"];
export const FOOTERS = ["bar", "rule", "stack"];
export const FEATS = ["chips", "list", "numbered", "inline"];
export const FONTS = ["noto", "serif", "modern", "display", "tech"];

const T = (id, group, ar, en, o) => ({ id, group, name: { ar, en }, caps: false, feat: "chips", footer: "bar", font: "noto", ...o });

export const TEMPLATES = [
  // ---- العطور ----
  T("frag-noir-cinema", "fragrance", "ليل سينمائي", "Cinematic Noir", { comp: "cinema", scene: "luxe-noir", mood: ["cinematic", "luxury"], badge: "seal", price: "plain", cta: "outline", footer: "stack", feat: "inline", font: "serif", caps: true }),
  T("frag-ivory-editorial", "fragrance", "مجلة العاج", "Ivory Editorial", { comp: "editorial", scene: "luxe-ivory", mood: ["magazine", "luxury"], badge: "ring", price: "plain", cta: "link", footer: "rule", feat: "numbered", font: "serif", caps: true }),
  T("frag-blush-card", "fragrance", "بطاقة وردية", "Blush Spotlight", { comp: "card", scene: "minimal-pastel", mood: ["minimal", "luxury"], badge: "tag", price: "outline", cta: "circle", footer: "stack", feat: "inline", font: "serif" }),
  // ---- المجوهرات ----
  T("jew-gold-card", "jewelry", "قرص ذهبي", "Golden Disc", { comp: "card", scene: "luxe-noir", mood: ["luxury"], badge: "seal", price: "plain", cta: "outline", footer: "stack", feat: "inline", font: "serif", caps: true }),
  T("jew-ivory-minimal", "jewelry", "عاج هادئ", "Quiet Ivory", { comp: "minimal", scene: "luxe-ivory", mood: ["minimal", "luxury"], badge: "ring", price: "plain", cta: "link", footer: "rule", feat: "inline", font: "serif", caps: true }),
  T("jew-teal-hero", "jewelry", "زمرد سينمائي", "Teal Cinematic", { comp: "hero", scene: "cinema-teal", mood: ["cinematic", "luxury"], badge: "diamond", price: "plain", cta: "outline", footer: "rule", feat: "inline", font: "serif" }),
  // ---- الإلكترونيات ----
  T("tech-neon-hero", "electronics", "نيون تقني", "Neon Tech", { comp: "hero", scene: "tech-neon", mood: ["tech"], badge: "flag", price: "tag", cta: "square", footer: "bar", feat: "chips", font: "tech", caps: true }),
  T("tech-graphite-editorial", "electronics", "جرافيت", "Graphite Spec", { comp: "editorial", scene: "tech-graphite", mood: ["tech", "magazine"], badge: "stamp", price: "plain", cta: "bar", footer: "rule", feat: "numbered", font: "modern", caps: true }),
  T("tech-minimal", "electronics", "تقني بسيط", "Clean Tech", { comp: "minimal", scene: "modern-block", mood: ["minimal", "tech"], badge: "ring", price: "plain", cta: "link", footer: "stack", feat: "inline", font: "modern" }),
  // ---- الأغذية ----
  T("food-citrus-offer", "food", "عرض حمضي", "Citrus Offer", { comp: "behind", scene: "fresh-citrus", mood: ["offer", "youth"], badge: "burst", price: "pill", cta: "pill", footer: "bar", feat: "chips", font: "display" }),
  T("food-natural-editorial", "food", "طبيعة ومجلة", "Natural Editorial", { comp: "editorial", scene: "natural-garden", mood: ["natural", "magazine"], badge: "ribbon", price: "plain", cta: "square", footer: "rule", feat: "numbered", font: "serif" }),
  T("food-cream-card", "food", "بطاقة كريمية", "Cream Plate", { comp: "card", scene: "magazine-cream", mood: ["magazine", "natural"], badge: "tag", price: "tag", cta: "pill", footer: "stack", feat: "inline", font: "display" }),
  // ---- الأزياء ----
  T("fash-magazine-editorial", "fashion", "غلاف مجلة", "Magazine Cover", { comp: "editorial", scene: "magazine-cream", mood: ["magazine"], badge: "stamp", price: "plain", cta: "link", footer: "rule", feat: "numbered", font: "serif", caps: true }),
  T("fash-youth-poster", "fashion", "ملصق شبابي", "Youth Poster", { comp: "behind", scene: "youth-pop", mood: ["youth", "offer"], badge: "diamond", price: "tag", cta: "square", footer: "bar", feat: "chips", font: "display", caps: true }),
  T("fash-minimal", "fashion", "أناقة هادئة", "Soft Minimal", { comp: "minimal", scene: "minimal-pastel", mood: ["minimal"], badge: "ring", price: "plain", cta: "link", footer: "stack", feat: "inline", font: "modern" }),
  // ---- التجميل ----
  T("beauty-linen-card", "beauty", "قرص كتاني", "Linen Spotlight", { comp: "card", scene: "natural-linen", mood: ["natural", "minimal"], badge: "tag", price: "outline", cta: "circle", footer: "stack", feat: "inline", font: "serif" }),
  T("beauty-ivory-hero", "beauty", "عاج فاخر", "Ivory Luxe", { comp: "hero", scene: "luxe-ivory", mood: ["luxury"], badge: "seal", price: "pill", cta: "outline", footer: "rule", feat: "chips", font: "serif" }),
  T("beauty-teal-cinema", "beauty", "تجميل سينمائي", "Cinematic Beauty", { comp: "cinema", scene: "cinema-teal", mood: ["cinematic"], badge: "ring", price: "plain", cta: "outline", footer: "stack", feat: "inline", font: "serif" }),
  // ---- المنزل ----
  T("home-natural-editorial", "home", "بيت طبيعي", "Natural Home", { comp: "editorial", scene: "natural-garden", mood: ["natural", "magazine"], badge: "flag", price: "plain", cta: "square", footer: "rule", feat: "numbered", font: "modern" }),
  T("home-modern-split", "home", "عصري جانبي", "Modern Split", { comp: "split", scene: "modern-block", mood: ["minimal", "commercial"], badge: "ribbon", price: "tag", cta: "square", footer: "bar", feat: "list", font: "modern" }),
  T("home-linen-minimal", "home", "كتان هادئ", "Linen Calm", { comp: "minimal", scene: "natural-linen", mood: ["minimal", "natural"], badge: "ring", price: "plain", cta: "link", footer: "stack", feat: "inline", font: "serif" }),
  // ---- الرياضة ----
  T("sport-offer-burst", "sports", "عرض رياضي", "Sport Offer", { comp: "behind", scene: "offer-red", mood: ["offer"], badge: "burst", price: "pill", cta: "pill", footer: "bar", feat: "chips", font: "display", caps: true }),
  T("sport-youth-hero", "sports", "حيوية شبابية", "Youth Energy", { comp: "hero", scene: "youth-pop", mood: ["youth"], badge: "flag", price: "tag", cta: "square", footer: "bar", feat: "chips", font: "display", caps: true }),
  T("sport-graphite-cinema", "sports", "أداء سينمائي", "Cinematic Performance", { comp: "cinema", scene: "tech-graphite", mood: ["cinematic", "tech"], badge: "stamp", price: "plain", cta: "outline", footer: "stack", feat: "inline", font: "display", caps: true }),
  // ---- الأطفال ----
  T("kids-sky-card", "kids", "سماء مرحة", "Playful Sky", { comp: "card", scene: "kids-sky", mood: ["youth"], badge: "pill", price: "pill", cta: "pill", footer: "bar", feat: "chips", font: "display" }),
  T("kids-citrus-offer", "kids", "عرض مشرق", "Bright Offer", { comp: "hero", scene: "fresh-citrus", mood: ["offer", "youth"], badge: "burst", price: "pill", cta: "pill", footer: "bar", feat: "chips", font: "display" }),
  T("kids-pastel-minimal", "kids", "باستيل لطيف", "Soft Pastel", { comp: "minimal", scene: "minimal-pastel", mood: ["minimal", "youth"], badge: "tag", price: "plain", cta: "circle", footer: "stack", feat: "inline", font: "modern" }),
];

export const TEMPLATE_IDS = TEMPLATES.map((t) => t.id);
export const getTemplate = (id) => TEMPLATES.find((t) => t.id === id) || null;

/*
 * الاختيار الذكي: فئة المنتج أولاً، ثم المقاس، ثم لون المنتج (تباين)، ثم وجود سعر/خصم، ثم طول العنوان.
 * يرجع قائمة مرتبة؛ الأول هو الاختيار التلقائي، ويستطيع التاجر اختيار أي قالب آخر.
 */
export function rankTemplates({ group = "general", format = "1:1", analysis = null, hasDiscount = false, hasPrice = false, titleLen = 12, hasContact = false, variant = 0 }) {
  const story = format === "9:16", landscape = format === "16:9";
  const scored = TEMPLATES.map((t, i) => {
    let s = t.group === group ? 100 : group === "general" ? 40 : 0;
    if (group === "general") s += t.mood.includes("minimal") ? 24 : t.mood.includes("commercial") ? 20 : t.mood.includes("magazine") ? 10 : 0; // المنتجات العامة: هويات محايدة تناسب أي شكل
    // عروض وخصومات: الهويات الجريئة أولاً؛ بدونها نفضّل الهدوء
    if (hasDiscount) s += t.mood.includes("offer") ? 18 : t.mood.includes("youth") ? 6 : 0; else if (t.mood.includes("offer")) s -= 12;
    // عنوان طويل: لا للتكوينات التي تعتمد عنواناً ضخماً خلف المنتج
    if (titleLen > 26 && t.comp === "behind") s -= 14;
    // القصص الرأسية تحب البطاقة/السينمائي/الصغير؛ الأفقي يعيد توزيع الأعمدة
    if (story && (t.comp === "cinema" || t.comp === "card" || t.comp === "minimal")) s += 6;
    if (landscape && (t.comp === "split" || t.comp === "editorial")) s += 6;
    // تباين لون المنتج مع الخلفية
    if (analysis) {
      const darkScene = SCENES[t.scene]?.mood === "dark";
      if (analysis.dark && darkScene && SCENES[t.scene]?.kind !== "lowkey") s -= 10;
      if (analysis.light && !darkScene && SCENES[t.scene]?.kind !== "sweep") s -= 4;
    }
    // بدون سعر: لا فائدة من قوالب بُنيت حول السعر
    if (!hasPrice && (t.price === "band" || t.mood.includes("offer"))) s -= 6;
    return { t, s: s - i * 0.001 };
  }).sort((a, b) => b.s - a.s);
  const list = scored.map((x) => x.t);
  // التنوع بين النسخ: نبدّل بين أفضل القوالب في الفئة نفسها
  const top = list.filter((t) => t.group === group).slice(0, 3);
  if (top.length && variant) { const k = variant % top.length; return [top[k], ...list.filter((t) => t !== top[k])]; }
  return list;
}

/*
 * تحليل المنتج المستقل (مجاني، محلي، بلا نموذج ولا API): يجمع بيانات التاجر (الاسم/الفئة/الوصف/السعر) مع قياسات الصورة
 * ويُنتج: فئة (مع طلب تأكيد عند الشك)، ألوان، سمات شكل، جودة الصورة وتنبيهاتها، مقترحات ميزات من وصف التاجر نفسه فقط،
 * وتصاميم مرتّبة. لا يخترع مواصفات ولا ادعاءات، ولا يغيّر نص التاجر.
 */
import { CATEGORIES, CATEGORY_LABELS, LEX, detectCategory, planOptions } from "../recipes/intel.js";
import { claimAdvisories, tidyText } from "../scene/copyrules.js";

const CAT_EN = { perfume_incense: "Perfume & incense", food_restaurant: "Food & restaurants", beauty_care: "Beauty & care", electronics: "Electronics", shoes_sport: "Shoes & sport", watches: "Watches", beverages: "Beverages", sweets_dates: "Sweets & dates", jewelry: "Jewelry", fashion: "Fashion", furniture_decor: "Furniture & decor", auto_accessories: "Auto accessories", general: "General" };
export const categoryLabel = (id, lang = "ar") => (lang === "en" ? CAT_EN[id] : CATEGORY_LABELS[id]) || (lang === "en" ? "General" : "عام");
export { CATEGORIES };
const norm = (s) => String(s || "").toLowerCase().replace(/[\u064B-\u065F\u0640]/g, "");

/** ترتيب الفئات المحتملة من النص (لتقديم بدائل عند التأكيد) */
export function rankCategories({ name = "", category = "", description = "" }) {
  const text = norm(`${category} ${name} ${description}`), cat = norm(category), r = [];
  for (const [k, re] of Object.entries(LEX)) { const m = text.match(new RegExp(re.source, "g")); if (m) r.push({ id: k, score: m.length + (new RegExp(re.source).test(cat) ? 2 : 0) }); }
  return r.sort((a, b) => b.score - a.score);
}

const BAD_PHRASE = /(^|\s)(سعر|ريال|درهم|aed|sar|usd|\$|خصم|تخفيض|عرض|discount|sale|price)(\s|$)/i;
/** ميزات مقترحة من وصف التاجر: عبارات قصيرة كتبها بنفسه (لا توليد). تُستبعد الطويلة والمكررة وعبارات السعر */
export function suggestFeatures(description = "", { max = 6, maxLen = 24 } = {}) {
  const parts = String(description || "").split(/[\n\r،,؛;.!؟?•·●▪\-–—|/]+/).map((p) => tidyText(p)).filter(Boolean);
  const seen = new Set(), ok = [], tooLong = [];
  for (const p of parts) {
    const key = norm(p); if (p.length < 2 || seen.has(key) || BAD_PHRASE.test(p) || /^\d+$/.test(p)) continue; seen.add(key);
    (p.length <= maxLen ? ok : tooLong).push(p);
  }
  const adv = (t) => claimAdvisories({ features: [t] }).length > 0;
  return { suggested: ok.slice(0, max).map((text) => ({ text, advisory: adv(text) })), tooLong: tooLong.slice(0, 4), };
}

const T = {
  low_res: { ar: "دقة الصورة منخفضة؛ قد يظهر المنتج غير حاد في الفيديو. صوّر من مسافة أقرب أو بدقة أعلى.", en: "Low image resolution; the product may look soft in video. Shoot closer or at higher resolution." },
  blurry: { ar: "الصورة تبدو غير حادة (اهتزاز أو تركيز). التقاط أوضح يعطي إعلاناً أفضل.", en: "The photo looks blurry. A sharper shot gives a better ad." },
  too_dark: { ar: "الصورة معتمة؛ جرّب إضاءة أقوى.", en: "The photo is too dark; try stronger light." },
  too_bright: { ar: "الصورة محروقة الإضاءة؛ خفّض الإضاءة المباشرة.", en: "The photo is overexposed; reduce direct light." },
  cut_edge: { ar: "المنتج يلامس حافة الصورة وقد يظهر مبتوراً. اترك هامشاً حوله عند التصوير.", en: "The product touches the photo edge and may look cropped. Leave a margin when shooting." },
  tiny: { ar: "المنتج صغير داخل الصورة؛ قرّب الكاميرا ليملأ الإطار.", en: "The product is small in the frame; move closer." },
  need_category: { ar: "لم أستطع تحديد فئة المنتج من اسمه ووصفه. اختر الفئة ليناسبها التصميم.", en: "Could not infer the category from the name and description. Pick one so the design fits." },
  claim: { ar: "عبارة مثل «{w}» تحتاج أن تكون صحيحة وقابلة للإثبات.", en: "A phrase like “{w}” must be true and provable." },
};
const sev = { low_res: "warn", blurry: "warn", too_dark: "warn", too_bright: "warn", cut_edge: "warn", tiny: "info", need_category: "action", claim: "info" };

/**
 * in: { name, category, description, price, lang, forceCategory, an (analyzeRaw), colors, sharp, imgW, imgH, cutQ, hasOriginal }
 */
export function analyzeProduct(inp) {
  const { name = "", category = "", description = "", lang = "ar", forceCategory = null, an = {}, colors = [], sharp = null, imgW = 0, imgH = 0, cutQ = { ok: true }, hasOriginal = false } = inp;
  const det = forceCategory ? { category: forceCategory, confidence: 1, needsConfirm: false, reasons: ["merchant-confirmed"] } : detectCategory({ name, category, description });
  const alts = rankCategories({ name, category, description }).filter((c) => c.id !== det.category).slice(0, 3).map((c) => ({ id: c.id, label: categoryLabel(c.id, lang) }));
  const traits = { aspect: an.aspect ?? null, hue: an.hue ?? null, neutral: !!an.neutral, dark: !!an.dark, light: !!an.light, lum: an.luminance ?? 0.45, wide: (an.aspect ?? 1) > 1.35, tall: (an.aspect ?? 1) < 0.72, small: (an.coverage ?? 1) < 0.18 };
  const issues = [], add = (code, extra = {}) => issues.push({ code, severity: sev[code], text: T[code][lang === "en" ? "en" : "ar"].replace("{w}", extra.word || ""), ...extra });
  const minSide = Math.min(imgW || 9999, imgH || 9999);
  if (imgW && minSide < 600) add("low_res");
  if (sharp?.value != null && sharp.value < 350) add("blurry", { value: sharp.value });
  if ((an.luminance ?? 0.5) < 0.12) add("too_dark"); if ((an.luminance ?? 0.5) > 0.92) add("too_bright");
  if (!cutQ.ok) add("cut_edge", { reason: cutQ.reason });
  if (an.coverage != null && an.coverage < 0.08) add("tiny");
  if (det.needsConfirm) add("need_category");
  const feats = suggestFeatures(description);
  const adv = claimAdvisories({ title: name, features: feats.suggested.map((f) => f.text) }); for (const a of adv) add("claim", { word: a.word, field: a.field });
  const plan = planOptions({ name, category, description, traits: { ...traits, avgRgb: an.avgRgb }, cutQ, hasOriginal, forceCategory: det.category === "general" ? undefined : det.category });
  const score = Math.max(0, 100 - issues.reduce((s, i) => s + (i.severity === "warn" ? 20 : i.severity === "action" ? 10 : 3), 0));
  return { category: { id: det.category, label: categoryLabel(det.category, lang), confidence: det.confidence, needsConfirm: !!det.needsConfirm, confirmed: !!forceCategory, alternatives: alts }, colors, traits, quality: { score, issues, sharpness: sharp?.value ?? null, width: imgW, height: imgH }, features: feats, design: { kit: plan.kit.id, why: plan.why, options: plan.options }, hasOriginal };
}

/*
 * ذكاء المنتج المحلي (بلا API): الاسم + الفئة المدخلة + الوصف + سمات الصورة (لون/أبعاد/قاعدة/جودة القص)
 * → فئة من 12 → «عدّة مشهد» (kit) → 3 أنماط مشاهد مختلفة فعلاً (تُرتَّب بقواعد، لا بقالب ثابت للجميع).
 * النص = ما أدخله التاجر فقط (اسم + سطر اختياري + دعوة عامة). لا مواصفات/فوائد/أسعار مخترعة.
 */
import { scoreCategories } from "./classify.js";
export const CATEGORIES = ["perfume_incense", "food_restaurant", "beauty_care", "electronics", "shoes_sport", "watches", "beverages", "sweets_dates", "jewelry", "fashion", "furniture_decor", "auto_accessories"];
export const CATEGORY_LABELS = { perfume_incense: "العطور والبخور", food_restaurant: "المطاعم والأغذية", beauty_care: "التجميل والعناية", electronics: "الإلكترونيات", shoes_sport: "الأحذية والرياضة", watches: "الساعات", beverages: "المشروبات", sweets_dates: "الحلويات والتمور", jewelry: "المجوهرات", fashion: "الملابس والأزياء", furniture_decor: "الأثاث والديكور", auto_accessories: "إكسسوارات السيارات" };
export const LEX = {
  perfume_incense: /perfume|parfum|fragrance|cologne|oud|incense|bakhoor|عطر|عطور|بارفان|عود|دخون|بخور|مسك|دهن|شانيل|chanel|dior|daisy|ديزي|marc jacobs|مارك جاكوبس|عنبر|مبخرة/,
  food_restaurant: /restaurant|meal|burger|pizza|grill|shawarma|salad|sandwich|food|fresh|fruit|vegetable|organic|honey|olive|canned|beans|hummus|tuna|rice|flour|spice|jam|sauce|oil|pasta|معلب|معلبات|فول|حمص|تونة|رز|أرز|دقيق|بهارات|مربى|صلصة|زيت|معكرونة|مطعم|وجبة|برجر|بيتزا|مشويات|شاورما|سلطة|اكل|أكل|طعام|فواكه|فاكهة|خضار|طازج|عسل|زيتون|سلة|عضوي|بقالة/,
  beauty_care: /cream|serum|skin|lipstick|makeup|cosmetic|shampoo|lotion|beauty|nail|كريم|سيروم|بشرة|مكياج|احمر|أحمر|شامبو|لوشن|عناية|تجميل|مناكير/,
  electronics: /camera|phone|laptop|headphone|earbud|speaker|tablet|gadget|console|charger|tv|كاميرا|جوال|هاتف|لابتوب|سماعة|سماعات|ايفون|آيفون|تقني|الكتروني|إلكتروني|شاحن|تلفزيون|lumix/,
  shoes_sport: /shoe|sneaker|boot|sport|nike|adidas|puma|running|gym|حذاء|احذية|أحذية|جزمة|نايك|رياض|جري|جيم|فانز|vans/,
  watches: /watch|rolex|chronograph|ساعة|ساعات|رولكس/,
  beverages: /juice|drink|water|tea|soda|cola|coffee|beverage|عصير|مشروب|مشروبات|ماء|مياه|شاي|قهوة|كولا|مياه/,
  sweets_dates: /dessert|sweet|cake|chocolate|candy|date|dates|halwa|baklava|cookie|pastry|حلو|حلى|حلويات|حلوى|كيك|شوكولا|تمر|تمور|بقلاوة|معمول|مكسرات|لقيمات/,
  jewelry: /jewel|gold|ring|necklace|diamond|bracelet|earring|ذهب|خاتم|مجوهرات|عقد|سوار|الماس|ألماس|اقراط|أقراط|فضة|لؤلؤ/,
  fashion: /shirt|dress|abaya|thobe|jacket|bag|handbag|cap|hat|jeans|fashion|clothes|scarf|قميص|ثوب|عباية|فستان|جاكيت|شنطة|حقيبة|كاب|قبعة|ملابس|أزياء|ازياء|بنطلون|شماغ|غترة/,
  furniture_decor: /vase|lamp|candle|sofa|chair|table|furniture|decor|carpet|pillow|plant|مزهرية|اضاءة|إضاءة|شمعة|اثاث|أثاث|ديكور|سجاد|وسادة|كنب|كرسي|طاولة|نبتة|نبات|مفروشات/,
  auto_accessories: /car|tire|tyre|auto|steering|seat cover|dash|wheel|سيارة|سيارات|اطار|إطار|دركسون|مقود|فرش|اكسسوارات السيارة|كفر|عجلة|جنط/,
};
/* عدّات المشاهد. styles = ترتيب الأنماط المفضّلة (قابل للتعديل بقواعد السمات). popHue/popS/popL لنمط الألوان الجريئة */
const K = (o) => ({ fx: [], niche: "arch", paper: null, popS: 70, popL: 55, popHue: null, ...o });
export const KITS = {
  perfume_incense: K({ id: "perfume_incense", mood: "perfume", key: "255,214,165", fill: "120,150,200", accent: "238,200,140", title: ["#fff4d8", "#ebc98a", "#b88a45"], floor: "marble-white", floorTint: "rgb(150,130,112)", floorLight: "rgb(238,228,214)", wallTex: "concrete-fine", wallBase: "#8a7560", plat: "marble-white", fx: ["smoke", "dust"], styles: ["studio", "architect", "tabletop"], paper: "#e9dfd1" }),
  food_restaurant: K({ id: "food_restaurant", mood: "food", key: "255,206,140", fill: "200,120,60", accent: "255,214,150", title: ["#fff8e8", "#ffd592", "#e0903f"], floor: "wood-warm", floorTint: "rgb(170,130,96)", floorLight: "rgb(236,214,184)", wallTex: "wood-floor-dark", wallBase: "#5a3a22", plat: "wood-warm", fx: ["steam", "embers", "leaves"], styles: ["tabletop", "pop", "studio"], popHue: 18, foodish: true }),
  beauty_care: K({ id: "beauty_care", mood: "jewel", key: "255,226,214", fill: "230,170,190", accent: "246,214,200", title: ["#fff7f2", "#f6d6c8", "#cf9e92"], floor: "marble-white", floorTint: "rgb(200,180,172)", floorLight: "rgb(244,232,226)", wallTex: "concrete-fine", wallBase: "#b49a90", plat: "marble-white", fx: ["mist", "dust"], styles: ["editorial", "pop", "architect"], popHue: 345, popS: 55, popL: 72 }),
  electronics: K({ id: "electronics", mood: "neon", key: "90,220,255", fill: "255,90,200", accent: "120,225,255", title: ["#ffffff", "#c9f1ff", "#59c8f0"], floor: "metal-dark", floorL: "concrete-fine", floorTint: "rgb(120,140,160)", floorLight: "rgb(214,220,228)", wallTex: "metal-plate", wallBase: "#2a3544", plat: "metal-dark", niche: "rect", fx: ["trails", "rings"], styles: ["studio", "pop", "editorial"], popHue: 215, popS: 80, popL: 45 }),
  shoes_sport: K({ id: "shoes_sport", mood: "pop", key: "170,205,255", fill: "255,140,70", accent: "190,225,255", title: ["#ffffff", "#dbe9ff", "#8fb6f5"], floor: "concrete-fine", floorTint: "rgb(110,118,132)", floorLight: "rgb(205,210,216)", wallTex: "concrete-fine", wallBase: "#59616e", plat: "concrete-fine", niche: "rect", fx: ["speed", "chalk"], styles: ["pop", "studio", "architect"], popHue: 12, popS: 85, popL: 52 }),
  watches: K({ id: "watches", mood: "jewel", key: "255,222,170", fill: "110,140,190", accent: "226,198,150", title: ["#fff6de", "#e4c98f", "#a98a52"], floor: "leather-dark", floorTint: "rgb(150,120,100)", floorLight: "rgb(220,208,192)", wallTex: "leather-dark", wallBase: "#2a1d18", plat: "leather-dark", niche: "rect", fx: ["sparkle", "dust"], styles: ["showcase", "studio", "architect"] }),
  beverages: K({ id: "beverages", mood: "pop", key: "200,235,255", fill: "255,150,80", accent: "255,255,255", title: ["#ffffff", "#e6f4ff", "#9ccaf0"], floor: "tiles-stone", floorTint: "rgb(150,170,190)", floorLight: "rgb(222,230,236)", wallTex: "concrete-fine", wallBase: "#506070", plat: "tiles-stone", niche: "rect", fx: ["mist", "droplets"], styles: ["pop", "tabletop", "studio"], popHue: 200, popS: 80, popL: 50 }),
  sweets_dates: K({ id: "sweets_dates", mood: "food", key: "255,196,120", fill: "180,110,60", accent: "255,200,120", title: ["#fff3dc", "#ffcf8a", "#d9873a"], floor: "wood-warm", floorTint: "rgb(160,120,86)", floorLight: "rgb(236,214,184)", wallTex: "wood-floor-dark", wallBase: "#6a4528", plat: "wood-warm", fx: ["steam", "embers"], styles: ["tabletop", "architect", "studio"], foodish: true }),
  jewelry: K({ id: "jewelry", mood: "jewel", key: "255,230,190", fill: "150,120,200", accent: "240,214,160", title: ["#fff8e6", "#f0d79b", "#b9984f"], floor: "leather-dark", floorTint: "rgb(120,90,100)", floorLight: "rgb(236,220,214)", wallTex: "leather-dark", wallBase: "#2a1620", plat: "leather-dark", niche: "arch", fx: ["sparkle", "dust"], styles: ["showcase", "studio", "editorial"], popHue: 330, popS: 40, popL: 78, paper: "#efdfd8" }),
  fashion: K({ id: "fashion", mood: "pop", key: "255,236,214", fill: "180,150,255", accent: "255,240,220", title: ["#ffffff", "#f3e8da", "#bfa98f"], floor: "concrete-fine", floorTint: "rgb(160,150,142)", floorLight: "rgb(226,220,212)", wallTex: "concrete-fine", wallBase: "#8c8278", plat: "concrete-fine", niche: "rect", fx: ["chalk", "dust"], styles: ["editorial", "pop", "architect"], popHue: 280, popS: 60, popL: 62 }),
  furniture_decor: K({ id: "furniture_decor", mood: "home", key: "255,230,190", fill: "150,170,120", accent: "240,220,180", title: ["#fff8ea", "#e9d6ad", "#a89264"], floor: "wood-floor-dark", floorTint: "rgb(190,160,125)", floorLight: "rgb(226,212,190)", wallTex: "concrete-fine", wallBase: "#a09078", plat: "wood-warm", fx: ["leaves", "dust"], styles: ["tabletop", "editorial", "architect"], paper: "#e4dccd" }),
  auto_accessories: K({ id: "auto_accessories", mood: "neon", key: "255,90,70", fill: "90,170,255", accent: "255,120,100", title: ["#ffffff", "#ffd9d3", "#e0675a"], floor: "metal-dark", floorL: "concrete-fine", floorTint: "rgb(110,110,120)", floorLight: "rgb(200,200,206)", wallTex: "metal-plate", wallBase: "#2c2f36", plat: "metal-dark", niche: "rect", fx: ["speed", "trails"], styles: ["studio", "pop", "architect"], popHue: 0, popS: 85, popL: 45 }),
};
KITS.general = K({ id: "general", mood: "perfume", key: "255,238,214", fill: "150,170,210", accent: "232,214,186", title: ["#ffffff", "#f0e6d6", "#b8a88c"], floor: "concrete-fine", floorTint: "rgb(150,146,140)", floorLight: "rgb(228,224,218)", wallTex: "concrete-fine", wallBase: "#6c6862", plat: "concrete-fine", niche: "rect", fx: ["dust"], styles: ["studio", "editorial", "tabletop"], popHue: 210, popS: 45, popL: 62 });
const FALLBACK = KITS.general;
const hueDist = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const normAr = (s) => String(s || "").toLowerCase().replace(/[\u064B-\u065F\u0640]/g, "");
/** الفئة: نص (اسم+فئة+وصف) أولاً، ثم سمات الصورة بثقة منخفضة */
export function detectCategory({ name = "", category = "", description = "", traits = {} } = {}) {
  const r = scoreCategories({ name, category, description }, LEX), best = r[0], second = r[1];
  if (best) {
    const margin = second ? best.score - second.score : best.score, conf = +Math.min(0.95, 0.4 + best.score * 0.1 + Math.min(margin, 3) * 0.08).toFixed(2);
    const needsConfirm = !!second && margin < 0.5 && second.score >= 1; // فئتان متقاربتان: نطلب تأكيد التاجر
    return { category: best.id, confidence: conf, needsConfirm, reasons: [`text:${best.id}`, ...(second ? [`next:${second.id}`] : [])] };
  }
  // لا نخمّن الفئة من الصورة: تصميم عام + طلب تأكيد الفئة من التاجر
  return { category: "general", confidence: 0, needsConfirm: true, reasons: ["no-text-evidence"] };
}
/* مشروبات ساخنة (قهوة/شاي/شوكولاتة ساخنة): أجواء مقهى دافئة بدل الخلفية الباردة العامة للمشروبات؛ عصائر/مياه/غازيات تبقى على كيت المشروبات الباردة.
   لونان للمقهى (خشب دافئ / بار إسبريسو داكن) يُختاران بثبات من اسم المنتج فلا تتطابق خلفيات كل المنتجات. */
const HOT = /نسكاف|nescaf|قهو|coffee|كابتشينو|cappuccino|لاتيه|latte|اسبريسو|espresso|موكا|mocha|امريكانو|americano|كرك|karak|شاي|tea|chai|ماتشا|matcha|كاكاو|cocoa|شوكولاتة ساخنة|hot chocolate|(?:^|\s)بن(?:\s|$)/;
KITS.cafe_wood = K({ ...KITS.beverages, id: "beverages", mood: "food", key: "255,200,130", fill: "190,110,55", accent: "255,214,160", title: ["#fff6e6", "#f3cf94", "#c98a45"], floor: "wood-warm", floorTint: "rgb(150,105,70)", floorLight: "rgb(232,206,172)", wallTex: "wood-floor-dark", wallBase: "#4a2f1d", plat: "wood-warm", niche: "arch", fx: ["steam", "embers"], styles: ["tabletop", "studio", "pop"], popHue: 28, popS: 55, popL: 48, foodish: true });
KITS.cafe_bar = K({ ...KITS.beverages, id: "beverages", mood: "food", key: "255,184,110", fill: "120,70,40", accent: "240,196,140", title: ["#fff2dc", "#e8c48a", "#b07a3c"], floor: "leather-dark", floorTint: "rgb(110,78,56)", floorLight: "rgb(214,186,152)", wallTex: "wood-floor-dark", wallBase: "#2c1b10", plat: "wood-warm", niche: "arch", fx: ["steam", "embers"], styles: ["studio", "editorial", "tabletop"], popHue: 24, popS: 50, popL: 42, foodish: true });
import { productProfile, pickStyles } from "./director.js";
const hashStr = (s) => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
export function kitFor(c, { name = "", description = "" } = {}) {
  if (c === "beverages" && HOT.test(normAr(`${name} ${description}`))) return hashStr(normAr(name)) % 2 ? KITS.cafe_bar : KITS.cafe_wood;
  return KITS[c] || FALLBACK;
}
/** لون خلفية الأنماط الفاتحة/الجريئة: من لون المنتج (متمم) أو لون الفئة */
export function paperFor(kit, traits) {
  if (kit.paper) return kit.paper;
  const h = traits.hue != null && !traits.neutral ? (traits.hue + 180) % 360 : (kit.popHue ?? 40);
  return `hsl(${Math.round(h)},24%,86%)`;
}
export function popColor(kit, traits) {
  let h = kit.popHue ?? 30;
  if (traits.hue != null && !traits.neutral) { const comp = (traits.hue + 180) % 360; h = hueDist(comp, h) < 90 ? comp : h; } // يتجنّب تطابق لون الخلفية مع المنتج
  if (traits.hue != null && !traits.neutral && hueDist(h, traits.hue) < 35) h = (h + 150) % 360;
  return { h: Math.round(h), s: kit.popS, l: kit.popL };
}
const CTA = { ar: { default: "تسوّق الآن", food: "اطلب الآن", home: "اكتشف الآن" }, en: { default: "Shop now", food: "Order now", home: "Discover now" } };
/** نص: العنوان = الاسم؛ سطر ثانوي فقط إن أُدخل؛ الدعوة عامة بلا ادعاءات */
export function textPlan({ name, sub = "", kit, lang }) {
  const k = kit.foodish || ["food_restaurant", "beverages"].includes(kit.id) ? "food" : kit.id === "furniture_decor" ? "home" : "default";
  return { title: name, sub, cta: CTA[lang][k], detail: lang === "ar" ? "التفاصيل" : "Details" };
}
/** إدارة الأنماط: ترتيب الكيت + تعديلات بقواعد السمات. يرجع 3 أنماط مختلفة */
export function planOptions({ name, category, description, traits = {}, cutQ = { ok: true }, hasOriginal = false, forceCategory, seen = [], legacy = false, styles: forcedStyles = null } = {}) {
  const det = forceCategory ? { category: forceCategory, confidence: 1, reasons: ["forced"] } : detectCategory({ name, category, description, traits }), kit = kitFor(det.category, { name, description });
  const why = [];
  let exhaustedFlag = false, ranked;
  if (legacy) { // المسار القديم (للمقارنة فقط)
    const score = {}; kit.styles.forEach((s, i) => (score[s] = 3 - i)); for (const s of ["studio", "editorial", "architect", "tabletop", "pop", "showcase"]) score[s] ??= 0;
    if (traits.dark) { score.studio -= 0.6; score.showcase -= 0.6; score.editorial += 0.8; score.pop += 0.4; }
    if (traits.light && !traits.dark) { score.editorial -= 0.7; score.studio += 0.4; }
    if (traits.wide && traits.aspect > 1.6) { score.architect -= 1.0; score.pop += 0.3; }
    if (traits.small) score.showcase += 0.6;
    ranked = Object.entries(score).sort((a, b) => b[1] - a[1]).map(([s]) => s).filter((s) => s !== "showcase" || kit.styles.includes("showcase") || traits.small).slice(0, 3);
  } else {
    const prof = productProfile(det.category, traits, kit), pk = pickStyles(prof, { seen, kitStyles: kit.styles, seed: hashStr(normAr(name || "")) % 997 });
    exhaustedFlag = pk.exhausted; ranked = pk.styles; why.push(`director: ${prof.category}/${prof.shape}/${prof.material} → ${ranked.join(", ")}`);
  }
  if (Array.isArray(forcedStyles) && forcedStyles.length >= 3) { ranked = forcedStyles.slice(0, 3); why.push("saved styles"); }
  if (!cutQ.ok && hasOriginal) { ranked = ["photo", ...ranked.slice(0, 2)]; why.push("poor cut + original photo available→photo composition"); }
  else if (!cutQ.ok) why.push(`poor cut (${cutQ.reason}) and no original → cut-hiding composition rules`);
  return { detection: det, needsConfirm: !!det.needsConfirm, kit, why, options: ranked.map((recipe, i) => ({ id: `opt${i + 1}`, recipe, kitId: kit.id })), exhausted: !!exhaustedFlag };
}
/** خطة التعليق الصوتي (للمرحلة القادمة): نصوص لكل لقطة من بيانات التاجر فقط */
export function voicePlan({ tp, slots, lang }) {
  const line = { open: tp.title, hero: tp.sub || "", detail: "", macro: "", close: tp.cta };
  return slots.map((s) => ({ shot: s.shot, start: s.start, dur: s.dur, lang, text: line[s.shot.replace(/\d$/, "")] ?? "", note: "تعليق خليجي/إماراتي/إنجليزي يُضاف لاحقاً — لا نص مخترع" }));
}

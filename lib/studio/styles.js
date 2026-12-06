/*
 * اختيار تلقائي للنمط (اللوحة + التخطيط) حسب فئة المنتج ولون المنتج نفسه.
 * بدون أي خدمة خارجية. نفس المنتج يعطي نفس الاختيار دائماً (ثابت بالمعرّف)،
 * ومنتجات الفئة الواحدة تتنوع بين خيارين أو أكثر.
 */
export const GROUPS = [
  { id: "fragrance", re: /عطر|عود|بخور|دخون|مسك|دهن|perfume|fragrance|oud|cologne|incense|musk/i, palettes: ["gold", "night"], layouts: ["spotlight", "hero"] },
  { id: "food", re: /مطعم|وجب|برجر|بيتزا|حلو|كيك|قهو|شاي|عسل|تمر|مأكول|مشروب|عصير|food|burger|pizza|coffee|tea|cake|dessert|honey|dates|drink|juice|bakery|restaurant|chocolate/i, palettes: ["ember", "sunny", "sand"], layouts: ["spotlight", "hero"] },
  { id: "electronics", re: /إلكترون|الكترون|جوال|هاتف|سماع|لابتوب|حاسب|شاحن|كاميرا|electronic|phone|headphone|earbud|speaker|laptop|charger|camera|gadget|tech|tablet/i, palettes: ["night", "ocean"], layouts: ["split", "hero"] },
  { id: "fashion", re: /ملابس|عباي|ثوب|قميص|فستان|حذاء|شنط|نظار|أزياء|جاكيت|fashion|shirt|dress|shoe|bag|abaya|clothes|sneaker|glasses|jacket|hoodie/i, palettes: ["clean", "rose", "sand"], layouts: ["headline", "split"] },
  { id: "beauty", re: /تجميل|مكياج|عناية|بشرة|شعر|كريم|صابون|غسول|beauty|makeup|skin|cream|hair|soap|lotion|cosmetic|serum|cleanser/i, palettes: ["rose", "clean"], layouts: ["spotlight", "headline"] },
  { id: "home", re: /أثاث|ديكور|مفروش|مطبخ|منزل|شمع|home|furniture|decor|kitchen|candle|sofa|lamp/i, palettes: ["sand", "clean"], layouts: ["hero", "split"] },
  { id: "sports", re: /رياض|لياقة|صحة|مكمل|فيتامين|sport|fitness|gym|health|vitamin|supplement|protein/i, palettes: ["emerald", "ocean"], layouts: ["split", "hero"] },
  { id: "kids", re: /أطفال|ألعاب|لعبة|رضيع|kids|toy|baby|children/i, palettes: ["sunny", "ocean"], layouts: ["spotlight", "hero"] },
  { id: "jewelry", re: /مجوهر|ذهب|فضة|خاتم|ساعة|سوار|jewel|gold|silver|watch|ring|necklace|bracelet/i, palettes: ["gold", "night"], layouts: ["spotlight"] },
];
const DARK = ["night", "gold", "emerald", "ocean", "ember"];
const LIGHT = ["clean", "sand", "rose", "sunny"];

function hash(str) {
  let h = 2166136261;
  for (const ch of String(str || "")) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return Math.abs(h >>> 0);
}
const pick = (arr, seed) => arr[seed % arr.length];

export function detectGroup({ category = "", name = "", description = "" }) {
  // الفئة المكتوبة أولاً (أدق)، ثم اسم المنتج، ثم الوصف
  const hit =
    GROUPS.find((g) => g.re.test(String(category))) ||
    GROUPS.find((g) => g.re.test(String(name))) ||
    GROUPS.find((g) => g.re.test(String(description).slice(0, 200)));
  return hit || null;
}

/** luminance: 0..1 متوسط إضاءة بكسلات المنتج (من الصورة المقصوصة) */
export function chooseStyle({ category, name, description, productId, luminance = null, format = "1:1", requested = {} }) {
  const group = detectGroup({ category, name, description });
  const seed = hash(productId || name);
  let palette = group ? pick(group.palettes, seed) : pick(["night", "clean", "ocean", "sand"], seed);
  let layout = group ? pick(group.layouts, seed >>> 3) : pick(["hero", "spotlight", "headline"], seed >>> 3);

  // التباين مع المنتج: منتج داكن فوق خلفية داكنة أو أبيض فوق فاتحة يضيع
  if (luminance != null) {
    if (luminance < 0.24 && DARK.includes(palette)) palette = (group?.palettes.find((p) => LIGHT.includes(p))) || "clean";
    if (luminance > 0.86 && LIGHT.includes(palette)) palette = (group?.palettes.find((p) => DARK.includes(p))) || "night";
  }
  if (format === "9:16" && layout === "split") layout = "spotlight";

  if (requested.palette && requested.palette !== "auto") palette = requested.palette;
  if (requested.layout && requested.layout !== "auto") layout = requested.layout;
  if (format === "9:16" && layout === "split") layout = "spotlight";
  return { palette, layout, group: group?.id || "general" };
}

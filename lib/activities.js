/* الأنشطة التجارية المعروضة في زهلة. الفئة المخزّنة تطابق ما يتعرّف عليه محرك الاستوديو (lib/studio/styles.js). */
export const ACTIVITIES = [
  { id: "fragrance", icon: "fragrance", ar: "عطور وبخور", en: "Perfume & oud", category: "عطور وبخور" },
  { id: "food", icon: "food", ar: "مأكولات ومشروبات", en: "Food & drinks", category: "مأكولات ومشروبات" },
  { id: "electronics", icon: "electronics", ar: "إلكترونيات", en: "Electronics", category: "إلكترونيات" },
  { id: "fashion", icon: "fashion", ar: "أزياء وإكسسوارات", en: "Fashion", category: "أزياء وإكسسوارات" },
  { id: "jewelry", icon: "jewelry", ar: "مجوهرات وساعات", en: "Jewelry & watches", category: "مجوهرات وساعات" },
  { id: "beauty", icon: "beauty", ar: "تجميل وعناية", en: "Beauty & care", category: "تجميل وعناية" },
  { id: "home", icon: "home_goods", ar: "أثاث وديكور", en: "Home & decor", category: "أثاث وديكور" },
  { id: "plants", icon: "plants", ar: "ورد ونباتات", en: "Flowers & plants", category: "ورد ونباتات" },
  { id: "kids", icon: "kids", ar: "أطفال وألعاب", en: "Kids & toys", category: "أطفال وألعاب" },
  { id: "sports", icon: "sports", ar: "رياضة وصحة", en: "Sports & health", category: "رياضة وصحة" },
  { id: "general", icon: "general", ar: "منتجات عامة", en: "General", category: "عام" },
];

const RE = [
  ["plants", /ورد|زهر|نبات|نباتات|شتل|زرع|بذور|flower|plant|bouquet|floral|garden|succulent|seed/i],
  ["fragrance", /عطر|عود|بخور|دخون|مسك|دهن|perfume|fragrance|oud|cologne|incense|musk/i],
  ["food", /مطعم|وجب|برجر|بيتزا|حلو|كيك|قهو|شاي|عسل|تمر|مأكول|مشروب|عصير|food|burger|pizza|coffee|tea|cake|dessert|honey|dates|drink|juice|bake/i],
  ["electronics", /إلكترون|الكترون|جوال|هاتف|سماع|لابتوب|حاسب|شاحن|كاميرا|electronic|phone|headphone|earbud|speaker|laptop|charger|camera|gadget/i],
  ["jewelry", /مجوهر|ذهب|فضة|خاتم|ساعة|سوار|jewel|gold|silver|watch|ring|necklace|bracelet/i],
  ["fashion", /ملابس|عباي|ثوب|قميص|فستان|حذاء|شنط|نظار|أزياء|جاكيت|كاب|قبعة|fashion|shirt|dress|shoe|bag|abaya|clothes|sneaker|glasses|jacket|hoodie|cap\b|hat/i],
  ["beauty", /تجميل|مكياج|عناية|بشرة|شعر|كريم|صابون|غسول|beauty|makeup|skin|cream|hair|soap|lotion|cosmetic|serum|cleanser/i],
  ["home", /أثاث|ديكور|مفروش|مطبخ|منزل|شمع|home|furniture|decor|kitchen|candle|sofa|lamp/i],
  ["sports", /رياض|لياقة|صحة|مكمل|فيتامين|sport|fitness|gym|health|vitamin|supplement|protein/i],
  ["kids", /أطفال|ألعاب|لعبة|رضيع|kids|toy|baby|children/i],
];

/** نشاط المنتج من فئته المكتوبة أولاً ثم من اسمه */
export function activityOf(product) {
  const cat = String(product?.category || "");
  const name = String(product?.name || "");
  // تطابق تام مع اسم نشاط معروف أولاً (مثلاً «أزياء وإكسسوارات» كانت تُلتقط كمجوهرات لأن «إكسسوارات» تحوي «سوار»)
  const exact = ACTIVITIES.find((x) => x.category === cat || x.ar === cat || x.en === cat); if (exact && exact.id !== "general") return exact.id;
  for (const field of [cat, name]) {
    const hit = RE.find(([, re]) => re.test(field));
    if (hit) return hit[0];
  }
  return "general";
}
export const activityById = (id) => ACTIVITIES.find((a) => a.id === id) || ACTIVITIES[ACTIVITIES.length - 1];

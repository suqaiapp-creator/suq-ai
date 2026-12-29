/*
 * المخرج الفني: يقرأ ملف المنتج (فئة/شكل/لون/مادة) ويختار 3 أنماط مختلفة فعلاً ثم يعيد سبب كل اختيار.
 * seen = أنماط اقتُرحت سابقاً (لخاصية «اقترح تصاميم أخرى» دون تكرار). محلي بالكامل، بلا مزوّد مدفوع.
 */
/** خصائص كل نمط: tone (dark/light/color) — energy — luxury — حرارة — ملاءمة الفئات */
export const STYLE_TRAITS = {
  studio:     { tone: "dark",  energy: 0.3, lux: 0.9, cats: { perfume_incense: 3, watches: 2.5, jewelry: 2, beauty_care: 1.5, electronics: 1, general: 1 } },
  luxespot:   { tone: "dark",  energy: 0.2, lux: 1.0, cats: { perfume_incense: 3.5, jewelry: 3.5, watches: 3.5, beauty_care: 2, fashion: 1 } },
  editorial:  { tone: "light", energy: 0.3, lux: 0.6, cats: { beauty_care: 2.5, fashion: 2.5, furniture_decor: 2, general: 1.5, jewelry: 1.5 } },
  architect:  { tone: "dark",  energy: 0.3, lux: 0.7, cats: { furniture_decor: 2.5, electronics: 1.5, fashion: 1.5, auto_accessories: 1.5, general: 1 } },
  tabletop:   { tone: "light", energy: 0.35, lux: 0.4, cats: { food_restaurant: 3, beverages: 3, sweets_dates: 3, furniture_decor: 1.5 } },
  sunlit:     { tone: "light", energy: 0.35, lux: 0.4, cats: { food_restaurant: 3.5, beverages: 3, sweets_dates: 3, furniture_decor: 2.5, beauty_care: 1.5 } },
  bokehnight: { tone: "dark",  energy: 0.35, lux: 0.7, cats: { beverages: 3, sweets_dates: 3, food_restaurant: 2.5, perfume_incense: 1.5, jewelry: 1 } },
  pop:        { tone: "color", energy: 0.8, lux: 0.2, cats: { beverages: 2, sweets_dates: 2, general: 1.5, fashion: 1, beauty_care: 1 } },
  splitcolor: { tone: "color", energy: 0.6, lux: 0.3, cats: { fashion: 3, beauty_care: 2.5, general: 2, beverages: 1.5, sweets_dates: 1.5, shoes_sport: 1.5 } },
  billboard:  { tone: "color", energy: 0.9, lux: 0.2, cats: { shoes_sport: 3, fashion: 2.5, beverages: 2.5, food_restaurant: 2, auto_accessories: 2, general: 1.5 } },
  dynamic:    { tone: "dark",  energy: 1.0, lux: 0.3, cats: { shoes_sport: 3.5, auto_accessories: 3, electronics: 1.5, fashion: 1.5 } },
  neontech:   { tone: "dark",  energy: 0.8, lux: 0.4, cats: { electronics: 3.5, auto_accessories: 2, watches: 1 } },
  minimal:    { tone: "light", energy: 0.15, lux: 0.5, cats: { electronics: 2.5, beauty_care: 2.5, furniture_decor: 2, watches: 1.5, jewelry: 1.5, general: 2, fashion: 1.5 } },
  marble:     { tone: "light", energy: 0.2, lux: 0.9, cats: { perfume_incense: 3.2, jewelry: 3, watches: 2.6, beauty_care: 3, fashion: 1.2 } },
  cafe:       { tone: "dark",  energy: 0.35, lux: 0.4, cats: { beverages: 3.8, food_restaurant: 3, sweets_dates: 3.2 } },
  street:     { tone: "dark",  energy: 0.85, lux: 0.2, cats: { shoes_sport: 3.2, fashion: 3, auto_accessories: 2 } },
  pastel:     { tone: "light", energy: 0.3, lux: 0.4, cats: { beauty_care: 3, furniture_decor: 2.6, sweets_dates: 2, general: 1.8, fashion: 1.5 } },
  sale:       { tone: "color", energy: 1.0, lux: 0.1, cats: { general: 1.6, food_restaurant: 1.8, fashion: 1.4, electronics: 1.2, shoes_sport: 1.5 } },
  steam:      { tone: "dark",  energy: 0.4, lux: 0.4, cats: { food_restaurant: 4, beverages: 3.2, sweets_dates: 2.6 } },
  fresh:      { tone: "light", energy: 0.55, lux: 0.2, cats: { beverages: 4, food_restaurant: 1.6, sweets_dates: 1.8, beauty_care: 1.2 } },
  catalog:    { tone: "light", energy: 0.3, lux: 0.5, cats: { electronics: 3.4, auto_accessories: 2.4, general: 1.4, watches: 1.5 } },
  showcase:   { tone: "dark",  energy: 0.4, lux: 0.7, cats: { jewelry: 2, watches: 2, perfume_incense: 1.5, general: 0.5 } },
};
const LUX = new Set(["perfume_incense", "jewelry", "watches"]);
export const ALL_STYLES = Object.keys(STYLE_TRAITS);

/** ملف المنتج من السمات المحسوبة محلياً */
export function productProfile(category, traits = {}, kit = {}) {
  const shape = traits.tall ? "tall" : traits.wide ? "wide" : "compact";
  const material = traits.dark ? "dark" : traits.light ? "light" : "mid";
  return { category, shape, material, hue: traits.hue ?? null, neutral: !!traits.neutral, mood: kit.mood || "general", small: !!traits.small };
}

/** يختار n أنماطاً: أعلى ملاءمة، لكن كل نمط جديد يجب أن يختلف عن السابقين في النغمة/الطاقة (تنوّع حقيقي لا لوني فقط) */
export function pickStyles(profile, { n = 3, seen = [], kitStyles = [], cutOk = true, seed = 0 } = {}) {
  const sc = {};
  for (const id of ALL_STYLES) {
    const t = STYLE_TRAITS[id]; let s = t.cats[profile.category] ?? (t.cats.general ?? 0.2) * 0.6;
    if (kitStyles.includes(id)) s += 0.8;
    if (profile.material === "dark" && t.tone === "dark") s -= 0.9; // منتج داكن يضيع على خلفية داكنة
    if (profile.material === "light" && t.tone === "light" && id !== "minimal") s -= 0.5;
    if (profile.shape === "wide" && id === "luxespot") s -= 0.8; // قاعدة دائرية تناسب الطولي/المدمج
    if (profile.shape === "tall" && (id === "dynamic" || id === "billboard")) s -= 0.4;
    if (LUX.has(profile.category) && t.tone === "color") s -= 2.2; // فخامة: لا ألوان صارخة
    if (profile.category === "shoes_sport" && t.lux > 0.6) s -= 1.2;
    if (seen.includes(id)) s -= 2.5; // «اقترح غيرها»: لا نكرّر
    s += ((((seed + 1) * 2654435761 + id.length * 97 + id.charCodeAt(0) * 31) >>> 0) % 100) / 100 * 0.35; // كسر تعادل ثابت لكل منتج
    sc[id] = s;
  }
  const eligible = ALL_STYLES.filter((i) => !(LUX.has(profile.category) && STYLE_TRAITS[i].tone === "color")), unseen = eligible.filter((i) => !seen.includes(i));
  // «اقترح غيرها»: ما لم يُعرض بعد أولاً؛ عند النفاد نعيد الأقدم عرضاً فقط ونُعلِم الواجهة (exhausted) ولا نكرّر بصمت
  const exhausted = unseen.length < n, usable = exhausted ? [...unseen, ...[...new Set(seen)].filter((i) => eligible.includes(i)).slice(0, Math.max(n * 2, 6))] : unseen;
  const ranked = Object.entries(sc).filter(([id]) => usable.includes(id)).sort((a, b) => b[1] - a[1]).map(([id]) => id), out = [ranked[0]];
  while (out.length < n) {
    let best = null, bs = -1e9;
    for (const id of ranked) { if (out.includes(id)) continue; const t = STYLE_TRAITS[id]; let div = 0;
      for (const o of out) { const u = STYLE_TRAITS[o]; div += (t.tone !== u.tone ? 1.4 : -0.6) + Math.abs(t.energy - u.energy) * 1.2 + Math.abs(t.lux - u.lux) * 0.5; }
      const s = sc[id] * 0.9 + div / out.length; if (s > bs) { bs = s; best = id; } }
    out.push(best);
  }
  return { exhausted, styles: out, scores: Object.fromEntries(out.map((i) => [i, +sc[i].toFixed(2)])) };
}

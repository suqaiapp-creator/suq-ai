/*
 * مكتبة مشاهد زهلة (محلية 100%، بلا أصول خارجية): كل مشهد = تكوين + خامات + إضاءة + معالجة جدار + منصة مختلفة فعلياً، وليس مجرد ألوان.
 * الخامات كلها إجرائية في الـ shader (رخام/خشب/حجر/معدن/لامع/تيرازو) — لا ملفات صور ولا تراخيص طرف ثالث: التصميم أصلي لزهلة.
 *
 * الحقول:
 *  kind: sweep (خلفية متصلة) | surface (سطح بمنظور) | lowkey (إضاءة منخفضة دراماتيكية)
 *  material/mood/ped: الأرضية، الإضاءة العامة، المنصة (cyl|box|null)
 *  pedMat: solid | glass | stone | gold   — wall: plain|flute|arch|glow|blocks|rays|panels   — gobo: none|leaf|blinds|diag
 *  colors: ألوان المشهد الفعلية (جدار/أرضية/عروق/مفتاح) — تتجاوز لوحة المنتج لتبقى هوية المشهد ثابتة
 *  look: درجة الإضاءة (tint/تباين)  — ui: لوحة واجهة النص (من PALETTES)  — comp: التكوينات المفضلة
 */
export const SCENES = {
  "luxe-noir": {
    id: "luxe-noir", family: "Luxury", ar: "فاخر — أسود وذهب", en: "Luxury · Noir & Gold",
    kind: "lowkey", material: "marble", mood: "dark", ped: "cyl", pedMat: "gold", wall: "flute", gobo: "none",
    colors: { wall: ["#1a1712", "#07070a"], floor: ["#0d0d10", "#030304"], tone: "#15151a", vein: "#c9a24a", key: "#ffe2b0", accent: "#d9ae45" },
    look: { tint: [1.08, 1.0, 0.86], con: 1.1, ls: 1.1 }, reflect: 0.38, ui: "gold", comp: ["hero", "behind"], light: { x: 0.28, h: 1 },
  },
  "luxe-ivory": {
    id: "luxe-ivory", family: "Luxury", ar: "فاخر — عاجي ورخام", en: "Luxury · Ivory Marble",
    kind: "surface", material: "marble", mood: "light", ped: "box", pedMat: "stone", wall: "arch", gobo: "diag",
    colors: { wall: ["#f4ece0", "#e2d3bd"], floor: ["#ece7e0", "#d7d0c5"], tone: "#ece8e1", vein: "#8c8579", key: "#fff1dc", accent: "#b98a2e" },
    look: { tint: [1.05, 1.0, 0.92], con: 1.05, ls: 1.05 }, reflect: 0.3, ui: "sand", comp: ["hero", "split"], light: { x: 0.72, h: 1 },
  },
  "natural-garden": {
    id: "natural-garden", family: "Natural", ar: "طبيعي — حديقة وخشب", en: "Natural · Garden & Wood",
    kind: "surface", material: "wood", mood: "light", ped: null, pedMat: "solid", wall: "plain", gobo: "leaf",
    colors: { wall: ["#dfe8d2", "#b8c9a4"], floor: ["#b98a55", "#8a6139"], tone: "#a77947", vein: "#6c4a29", key: "#fff4d6", accent: "#2f7d4f" },
    look: { tint: [1.04, 1.02, 0.9], con: 1.04, ls: 1.1 }, reflect: 0.08, ui: "garden", comp: ["hero", "behind"], light: { x: 0.74, h: 1.1 },
  },
  "tech-neon": {
    id: "tech-neon", family: "Technology", ar: "تقنية — ضوء نيون", en: "Technology · Neon Glow",
    kind: "lowkey", material: "metal", mood: "dark", ped: "cyl", pedMat: "glass", wall: "glow", gobo: "none",
    colors: { wall: ["#0c1424", "#04070e"], floor: ["#0a0f18", "#020307"], tone: "#222a36", vein: "#6f8cff", key: "#cfe0ff", accent: "#34c8ff" },
    look: { tint: [0.92, 1.0, 1.12], con: 1.12, ls: 1.0 }, reflect: 0.34, ui: "tech", comp: ["hero", "behind", "split"], light: { x: 0.3, h: 1 },
  },
  "minimal-pastel": {
    id: "minimal-pastel", family: "Minimal", ar: "مينيمال — بيج ناعم", en: "Minimal · Soft Blush",
    kind: "sweep", material: "paper", mood: "light", ped: "cyl", pedMat: "stone", wall: "panels", gobo: "none",
    colors: { wall: ["#f7eee9", "#ead9d0"], floor: ["#f1e4dc", "#dfcbc0"], tone: "#efe2da", vein: "#bda69a", key: "#fff6ee", accent: "#c77d6a" },
    look: { tint: [1.02, 1.0, 0.98], con: 0.97, ls: 0.92 }, reflect: 0.06, ui: "blush", comp: ["hero", "behind"], light: { x: 0.3, h: 1 },
  },
  "fresh-citrus": {
    id: "fresh-citrus", family: "Fresh", ar: "منعش — إشراقة", en: "Fresh · Sunburst",
    kind: "surface", material: "terrazzo", mood: "light", ped: null, pedMat: "solid", wall: "rays", gobo: "none",
    colors: { wall: ["#ffd75a", "#ff9d3b"], floor: ["#f6efe2", "#e6dcc8"], tone: "#f3ece0", vein: "#ff8a3d", key: "#fffaf0", accent: "#e8590c" },
    look: { tint: [1.05, 1.02, 0.9], con: 1.08, ls: 1.15 }, reflect: 0.1, ui: "citrus", comp: ["hero", "behind"], light: { x: 0.7, h: 1 },
  },
  "modern-block": {
    id: "modern-block", family: "Modern", ar: "عصري — ألوان وظلال", en: "Modern · Colour Block",
    kind: "sweep", material: "concrete", mood: "light", ped: "box", pedMat: "solid", wall: "blocks", gobo: "blinds",
    colors: { wall: ["#e8e4dd", "#d9d3c9"], floor: ["#cfc9be", "#b7b0a3"], tone: "#bdb7ab", vein: "#8f897d", key: "#fff7ec", accent: "#2d6a4f" },
    look: { tint: [1.04, 1.0, 0.95], con: 1.1, ls: 1.12 }, reflect: 0.0, ui: "zahlaLight", comp: ["hero", "split"], light: { x: 0.8, h: 0.9 },
  },
  "commercial-burst": {
    id: "commercial-burst", family: "Commercial", ar: "تجاري — عرض قوي", en: "Commercial · Bold Offer",
    kind: "sweep", material: "gloss", mood: "dark", ped: "cyl", pedMat: "gold", wall: "rays", gobo: "none",
    colors: { wall: ["#14664a", "#052a1d"], floor: ["#0b3d2b", "#04160f"], tone: "#0e4a36", vein: "#d9ae45", key: "#fff2c8", accent: "#d9ae45" },
    look: { tint: [1.05, 1.0, 0.92], con: 1.1, ls: 1.1 }, reflect: 0.32, ui: "zahla", comp: ["hero", "behind"], light: { x: 0.3, h: 1 },
  },

  /* ===== مشاهد الهويات الإضافية (M2) ===== */
  "cinema-teal": {
    id: "cinema-teal", family: "Cinematic", ar: "سينمائي — أزرق مخضر", en: "Cinematic · Teal & Amber",
    kind: "lowkey", material: "gloss", mood: "dark", ped: null, pedMat: "solid", wall: "glow", gobo: "none",
    colors: { wall: ["#123b44", "#04141a"], floor: ["#0a2128", "#02090c"], tone: "#0d2a31", vein: "#e8964a", key: "#ffd9a8", accent: "#f0a04b" },
    uiP: { bg: ["#123b44", "#04141a"], ink: "#FFF3E2", sub: "#B9D6D8", accent: "#F0A04B", btnBg: "#F0A04B", btnText: "#1A0E02", dark: true },
    look: { tint: [1.08, 1.0, 0.9], con: 1.14, ls: 1.05 }, reflect: 0.3, comp: ["cinema", "hero"], light: { x: 0.3, h: 1 },
  },
  "magazine-cream": {
    id: "magazine-cream", family: "Magazine", ar: "مجلة — ورق كريمي", en: "Magazine · Cream Paper",
    kind: "sweep", material: "paper", mood: "light", ped: null, pedMat: "solid", wall: "plain", gobo: "none",
    colors: { wall: ["#f7f1e6", "#eadfcc"], floor: ["#efe6d6", "#ddd0b8"], tone: "#eee4d2", vein: "#b9a98c", key: "#fffaf0", accent: "#c8372d" },
    uiP: { bg: ["#f7f1e6", "#eadfcc"], ink: "#1B1612", sub: "#5A4E40", accent: "#C8372D", btnBg: "#1B1612", btnText: "#F7F1E6", dark: false },
    look: { tint: [1.03, 1.0, 0.94], con: 1.06, ls: 1.0 }, reflect: 0.0, comp: ["editorial", "card"], light: { x: 0.7, h: 1 },
  },
  "youth-pop": {
    id: "youth-pop", family: "Youth", ar: "شبابي — بنفسجي حيوي", en: "Youth · Electric Violet",
    kind: "sweep", material: "gloss", mood: "dark", ped: null, pedMat: "solid", wall: "plain", gobo: "none",
    colors: { wall: ["#5b2bd1", "#1c0b4d"], floor: ["#3a1a94", "#0f0630"], tone: "#2c1470", vein: "#c8ff3c", key: "#e9dcff", accent: "#c8ff3c" },
    uiP: { bg: ["#5b2bd1", "#1c0b4d"], ink: "#FFFFFF", sub: "#E2D6FF", accent: "#C8FF3C", btnBg: "#C8FF3C", btnText: "#1A0B45", dark: true },
    look: { tint: [1.0, 0.98, 1.1], con: 1.12, ls: 1.2 }, reflect: 0.2, comp: ["behind", "hero"], light: { x: 0.3, h: 1 },
  },
  "offer-red": {
    id: "offer-red", family: "Offer", ar: "عروض — أحمر وأصفر", en: "Offer · Red & Yellow",
    kind: "sweep", material: "gloss", mood: "dark", ped: "cyl", pedMat: "solid", wall: "rays", gobo: "none",
    colors: { wall: ["#c1121f", "#5e0610"], floor: ["#8d0d17", "#2e0307"], tone: "#7a0b14", vein: "#ffd60a", key: "#ffe9b0", accent: "#ffd60a" },
    uiP: { bg: ["#c1121f", "#5e0610"], ink: "#FFFFFF", sub: "#FFE3B8", accent: "#FFD60A", btnBg: "#FFD60A", btnText: "#3A0508", dark: true },
    look: { tint: [1.06, 1.0, 0.94], con: 1.1, ls: 1.2 }, reflect: 0.22, comp: ["behind", "hero"], light: { x: 0.5, h: 1 },
  },
  "natural-linen": {
    id: "natural-linen", family: "Natural", ar: "طبيعي — كتان وزيتوني", en: "Natural · Linen & Olive",
    kind: "surface", material: "concrete", mood: "light", ped: "box", pedMat: "stone", wall: "plain", gobo: "diag",
    colors: { wall: ["#e9e4d6", "#cfd2b8"], floor: ["#d6cfbc", "#b9b49c"], tone: "#cdc7b2", vein: "#8d8a73", key: "#fff6df", accent: "#5f7a3a" },
    uiP: { bg: ["#e9e4d6", "#cfd2b8"], ink: "#2A301C", sub: "#59603F", accent: "#5F7A3A", btnBg: "#2A301C", btnText: "#F3EEDD", dark: false },
    look: { tint: [1.03, 1.01, 0.93], con: 1.03, ls: 1.0 }, reflect: 0.05, comp: ["minimal", "editorial"], light: { x: 0.72, h: 1 },
  },
  "tech-graphite": {
    id: "tech-graphite", family: "Technology", ar: "تقنية — جرافيت وليموني", en: "Technology · Graphite & Lime",
    kind: "lowkey", material: "metal", mood: "dark", ped: "box", pedMat: "glass", wall: "panels", gobo: "none",
    colors: { wall: ["#26292e", "#0a0b0d"], floor: ["#15171a", "#040405"], tone: "#202328", vein: "#b6ff3b", key: "#e8f0ff", accent: "#b6ff3b" },
    uiP: { bg: ["#26292e", "#0a0b0d"], ink: "#F2F5F8", sub: "#A9B2BD", accent: "#B6FF3B", btnBg: "#B6FF3B", btnText: "#0B0F02", dark: true },
    look: { tint: [0.96, 1.0, 1.06], con: 1.14, ls: 1.0 }, reflect: 0.34, comp: ["editorial", "cinema"], light: { x: 0.3, h: 1 },
  },
  "kids-sky": {
    id: "kids-sky", family: "Youth", ar: "مرح — سماوي وبرتقالي", en: "Playful · Sky & Orange",
    kind: "sweep", material: "paper", mood: "light", ped: "cyl", pedMat: "solid", wall: "plain", gobo: "none",
    colors: { wall: ["#d8f0ff", "#9fd6f7"], floor: ["#c7e8fb", "#86c6ef"], tone: "#b8e0f7", vein: "#ffffff", key: "#ffffff", accent: "#ff7a1a" },
    uiP: { bg: ["#d8f0ff", "#9fd6f7"], ink: "#0F3252", sub: "#35607F", accent: "#FF7A1A", btnBg: "#FF7A1A", btnText: "#FFFFFF", dark: false },
    look: { tint: [1.02, 1.01, 1.0], con: 1.04, ls: 1.1 }, reflect: 0.05, comp: ["card", "hero"], light: { x: 0.35, h: 1 },
  },
};
export const SCENE_IDS = Object.keys(SCENES);
export const SCENE_FAMILIES = ["Luxury", "Natural", "Technology", "Minimal", "Fresh", "Modern", "Commercial", "Cinematic", "Magazine", "Youth", "Offer"];

/* نباتات/ورد: مجموعة طبيعية */
export const PLANT_RE = /ورد|زهر|نبات|نباتات|شتل|زرع|بذور|flower|plant|bouquet|floral|garden|succulent|seed/i;

/* ترتيب التفضيل لكل فئة منتج؛ الاختيار تلقائي ثابت بحسب المنتج (يتنوع بين الخيارات)، ويقدَّم «تجاري» عند وجود خصم */
export const SCENE_BY_GROUP = {
  fragrance: ["luxe-noir", "luxe-ivory", "commercial-burst"],
  jewelry: ["luxe-noir", "luxe-ivory", "minimal-pastel"],
  electronics: ["tech-neon", "modern-block", "commercial-burst"],
  food: ["fresh-citrus", "natural-garden", "commercial-burst"],
  fashion: ["modern-block", "minimal-pastel", "luxe-ivory"],
  beauty: ["minimal-pastel", "luxe-ivory", "natural-garden"],
  home: ["natural-garden", "minimal-pastel", "modern-block"],
  sports: ["modern-block", "tech-neon", "commercial-burst"],
  kids: ["fresh-citrus", "minimal-pastel", "commercial-burst"],
  plants: ["natural-garden", "minimal-pastel", "fresh-citrus"],
  general: ["commercial-burst", "minimal-pastel", "modern-block", "luxe-ivory"],
};

/** يرجع قائمة مشاهد مرتبة للمنتج: [مطلوب يدوياً] أو حسب الفئة، مع مراعاة تباين لون المنتج وحضور الخصم */
export function rankScenes({ group = "general", name = "", category = "", requested = null, analysis = null, hasDiscount = false }) {
  if (requested && SCENES[requested]) return [requested, ...SCENE_IDS.filter((x) => x !== requested)];
  const isPlant = PLANT_RE.test(`${category} ${name}`);
  let list = (isPlant ? SCENE_BY_GROUP.plants : SCENE_BY_GROUP[group] || SCENE_BY_GROUP.general).slice();
  if (hasDiscount && !list.includes("commercial-burst")) list.push("commercial-burst");
  if (hasDiscount && (group === "general")) list = ["commercial-burst", ...list.filter((x) => x !== "commercial-burst")];
  // التباين: منتج داكن جداً لا يوضع على مشهد داكن بلا إضاءة حواف (إلا lowkey)، وفاتح جداً لا يوضع على مشهد فاتح متصل
  if (analysis) {
    const bad = (id) => { const s = SCENES[id]; return (analysis.dark && s.mood === "dark" && s.kind !== "lowkey") || (analysis.light && s.mood === "light" && s.kind !== "sweep" && s.id !== "natural-garden"); };
    const ok = list.filter((id) => !bad(id)), no = list.filter(bad);
    list = ok.concat(no);
  }
  return list.concat(SCENE_IDS.filter((x) => !list.includes(x)));
}

// م0: نماذج الهويات الثلاث على صور حقيقية (محلي، بلا خدمات). node scripts/identity-m0.mjs <photos dir> <out dir> [formats csv] [langs csv]
import { register } from "node:module"; import { pathToFileURL } from "node:url"; import path from "node:path"; import fs from "node:fs";
register(pathToFileURL(path.resolve("scripts/lib/scene-loader.mjs")).href);
const { createCanvas, loadImage, GlobalFonts } = await import("@napi-rs/canvas");
const { cutoutProduct } = await import("../lib/studio/cutout.js"); const { analyzeProduct } = await import("../lib/studio/scene/analysis.js");
const { TPL_FONT_FILES } = await import("../lib/studio/scene/fontstack.js");
const core = await import("../lib/studio/identity/core.js"); const { buildNoir } = await import("../lib/studio/identity/noir.js"); const { buildSouq } = await import("../lib/studio/identity/souq.js"); const { buildMagazine } = await import("../lib/studio/identity/magazine.js");
export const BUILDERS = { noir: buildNoir, souq: buildSouq, magazine: buildMagazine };
const T = path.resolve("public/fonts/templates"), A = path.resolve("assets/fonts");
for (const [f, fam] of [...TPL_FONT_FILES, ["Lalezar-Regular.ttf", "ZLalezar"], ["Amiri-Regular.ttf", "ZahlaAmiriReg"]]) { try { GlobalFonts.registerFromPath(path.join(T, f), fam); } catch {} }
for (const [f, fam] of [["NotoSansArabic-Regular.ttf", "ZahlaArabicRegular"], ["NotoSansArabic-Bold.ttf", "ZahlaArabicBold"], ["NotoSans-Regular.ttf", "ZahlaEnglishRegular"], ["NotoSans-Bold.ttf", "ZahlaEnglishBold"]]) GlobalFonts.registerFromPath(path.join(A, f), fam);
export const mk = (w, h) => createCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
export const COPY = { // أسماء كما يظهر المنتج نفسه/وصف محايد؛ لا أسعار ولا مميزات
  cap: { ar: "كاب", en: "Cap" }, dessert: { ar: "حلوى بالمكسرات", en: "Nut dessert" }, fruit: { ar: "سلة فواكه", en: "Fruit basket" }, cans: { ar: "فول مدمس سادة", en: "Plain fava beans" }, plant: { ar: "شتلة", en: "Plant" },
};
export const UI = { ar: { cta: "اطلب الآن", detail: "التفاصيل" }, en: { cta: "Order now", detail: "Details" } };
export async function loadProduct(file) {
  const raw = fs.readFileSync(file); const cut = await cutoutProduct(raw); const an = await analyzeProduct(cut.buffer);
  const img = await loadImage(cut.buffer); const P = core.prepProduct(mk, img);
  return { P, an, cut, hue: core.rgbToHue(an.avgRgb || [128, 128, 128]), neutral: an.neutral, dark: an.dark };
}
export function scene(id, prod, fmt, lang, name, detail) {
  const [W, H] = core.FORMATS[fmt]; const u = UI[lang];
  return BUILDERS[id](mk, prod.P, { W, H, lang, title: COPY[name][lang], cta: u.cta, detailLabel: u.detail, hue: prod.hue, neutral: prod.neutral, dark: prod.dark, detail });
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , IN, OUT, fmts = "1:1", langs = "ar"] = process.argv; fs.mkdirSync(OUT, { recursive: true });
  for (const name of Object.keys(COPY)) {
    const prod = await loadProduct(path.join(IN, name + ".jpg")); const detail = core.bestDetail(mk, prod.P, { frac: 0.5, aspect: 1 });
    for (const id of Object.keys(BUILDERS)) for (const fmt of fmts.split(",")) for (const lang of langs.split(",")) {
      const t0 = Date.now(); const s = scene(id, prod, fmt, lang, name, detail); const [W, H] = core.FORMATS[fmt]; const cv = mk(W, H); s.poster(cv.getContext("2d"));
      fs.writeFileSync(path.join(OUT, `${id}_${name}_${fmt.replace(":", "x")}_${lang}.jpg`), await cv.encode("jpeg", 90)); console.log(id, name, fmt, lang, Date.now() - t0 + "ms");
    }
  }
}

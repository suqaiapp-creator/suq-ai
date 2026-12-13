import { FORMATS } from "./core.js";
import { createLuxury } from "./luxury.js";
import { createFood } from "./food.js";
import { createTech } from "./tech.js";
import { createPhoto } from "./photo.js";

export { FORMATS };
export const TEMPLATES = {
  luxury: { id: "luxury", ar: "فاخر", en: "Luxury", fits: ["fragrance", "jewelry", "beauty"], create: createLuxury, mood: "warm" },
  food: { id: "food", ar: "مطاعم وأغذية", en: "Food", fits: ["food"], create: createFood, mood: "bright" },
  cafe: { id: "cafe", ar: "مشهد فوتوغرافي", en: "Photo scene", fits: ["food"], create: createPhoto, mood: "warm" },
  tech: { id: "tech", ar: "تقنية", en: "Technology", fits: ["electronics"], create: createTech, mood: "warm" },
};

/* خطوط القوالب (كلها OFL، انظر public/fonts/templates/LICENSES.md) */
const FONT_DEFS = [
  ["TplCormorant", "Cormorant.ttf", "300 700"], ["TplCinzel", "Cinzel.ttf", "400 900"], ["TplAmiri", "Amiri-Regular.ttf", "400"], ["TplAmiri", "Amiri-Bold.ttf", "700"],
  ["TplLalezar", "Lalezar-Regular.ttf", "400"], ["TplArchivo", "ArchivoBlack-Regular.ttf", "400"],
  ["TplTajawal", "Tajawal-Regular.ttf", "400"], ["TplTajawal", "Tajawal-Medium.ttf", "500"], ["TplTajawal", "Tajawal-ExtraBold.ttf", "800"],
  ["TplMontserrat", "Montserrat.ttf", "100 900"], ["TplOrbitron", "Orbitron.ttf", "400 900"],
];
let fontsP = null;
export function loadTemplateFonts(base = "/fonts/templates/") {
  if (!fontsP) fontsP = Promise.all(FONT_DEFS.map(async ([fam, file, w]) => { const f = new FontFace(fam, `url(${base}${file})`, { weight: w }); await f.load(); document.fonts.add(f); })).then(() => true);
  return fontsP;
}

/**
 * منتج + معلومات + لغة + قالب = إعلان. spec: { template, product(canvas/bitmap/img), copy{title,subtitle,features[],price,oldPrice,cta,shopName,contact,currency}, lang:"ar"|"en", format, D, seed, makeCanvas }
 * يرجع { W, H, frame(ctx,t), still(ctx) }
 */
export function createTemplate(spec) {
  const [W, H] = FORMATS[spec.format || "1:1"], lang = spec.lang === "en" ? "en" : "ar";
  const T = TEMPLATES[spec.template]; if (!T) throw new Error("unknown_template");
  const D = spec.D || 15, makeCanvas = spec.makeCanvas || ((w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; });
  const r = T.create({ W, H, lang, rtl: lang === "ar", copy: spec.copy || {}, product: spec.product, makeCanvas, D, seed: spec.seed || 7, format: spec.format || "1:1", assets: spec.assets || {}, opts: spec.opts || {} });
  return { W, H, D, ...r, still: (c) => r.frame(c, D * 0.82) };
}

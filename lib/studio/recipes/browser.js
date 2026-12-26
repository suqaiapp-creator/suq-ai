/*
 * محوّل المتصفح لمحرك الوصفات الإبداعية: كل شيء على جهاز المستخدم (Canvas + FontFace)، بلا سيرفر توليد ولا API مدفوع.
 * يستخدم مكتبة خامات إجرائية (مولَّدة بالكود، ترخيصها مملوك) — لا يمس public/studio-lib غير الموثّقة.
 */
import { createAd, productTraits, cutQuality } from "./engine.js";
import { planOptions, textPlan } from "./intel.js";
import { prepProduct, FORMATS, releaseBlurPool } from "../identity/core.js";
import { analyzeRaw } from "../scene/analysis-core.js";
import { loadProceduralLib } from "./library-core.js";
import { buildAudio, SR } from "./audio-synth.js";
import { loadStudioFonts } from "../scene/video.js";
import { dominantColors, sharpness } from "../analysis/pixels.js";
import { analyzeProduct } from "../analysis/product.js";

export { FORMATS, releaseBlurPool };
export const mkBrowser = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

let fontsP = null;
/** خطوط الوصفات (كلها OFL، ملفاتها في public/fonts/templates) إضافةً لخطوط الاستوديو الأساسية */
export function loadRecipeFonts() {
  if (!fontsP) fontsP = (async () => {
    await loadStudioFonts();
    const defs = [["ZLalezar", "Lalezar-Regular.ttf", {}], ["ZahlaCormorant", "Cormorant.ttf", { weight: "300 700" }], ["ZahlaCormorantI", "CormorantItalic.ttf", { weight: "300 700" }]];
    await Promise.all(defs.map(async ([fam, file, d]) => { try { const f = new FontFace(fam, `url(/fonts/templates/${file})`, d); await f.load(); document.fonts.add(f); } catch {} }));
    return true;
  })();
  return fontsP;
}

let LIB = null;
const lib = () => (LIB ||= loadProceduralLib(mkBrowser));

/** تحليل خفيف على 64px (نفس حساب السيرفر: analysis-core) */
export function analyzeBitmap(img) {
  const w = img.width, h = img.height, s = 64 / Math.max(w, h), tw = Math.max(1, Math.round(w * s)), th = Math.max(1, Math.round(h * s));
  const c = mkBrowser(tw, th), x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, tw, th);
  const d = x.getImageData(0, 0, tw, th);
  return analyzeRaw(d.data, { width: tw, height: th }, w, h);
}

/** تحليل المنتج الكامل (مجاني ومحلي): بكسلات 128px + بيانات التاجر → تقرير منظّم */
export function analyzeFull(cut, { name = "", category = "", description = "", lang = "ar", forceCategory = null, hasOriginal = false } = {}) {
  const s = 128 / Math.max(cut.width, cut.height), tw = Math.max(1, Math.round(cut.width * s)), th = Math.max(1, Math.round(cut.height * s));
  const c = mkBrowser(tw, th), x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(cut, 0, 0, tw, th); const d = x.getImageData(0, 0, tw, th).data;
  const an = analyzeRaw(d, { width: tw, height: th }, cut.width, cut.height), P = prepProduct(mkBrowser, capBitmap(cut, 640));
  return analyzeProduct({ name, category, description, lang, forceCategory, an, colors: dominantColors(d, tw, th), sharp: sharpness(d, tw, th), imgW: cut.width, imgH: cut.height, cutQ: cutQuality(P), hasOriginal });
}

/** يحدّ حجم صورة القص المفكوكة لحماية ذاكرة iPhone (الأطول ≤ maxSide) دون المساس بالمقاس النهائي للتصدير */
export function capBitmap(img, maxSide = 1600) {
  const m = Math.max(img.width, img.height); if (m <= maxSide) return img;
  const s = maxSide / m, c = mkBrowser(img.width * s, img.height * s); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c;
}

/** يجهّز الإعلان: يرجع { ad, W, H, plan(خيارات)، audio() } — اللقطات تُرسم عبر ad.frame(ctx,t) */
export async function buildBrowserAd({ cut, name, sub = "", lang = "ar", format = "1:1", optIdx = 0, duration = 15, original = null, price = "", oldPrice = "", features = [], currency = "", forceCategory = null, description = "", category = "" }) {
  await loadRecipeFonts();
  const img = capBitmap(cut), P = prepProduct(mkBrowser, img), an = analyzeBitmap(img), cq = cutQuality(P);
  const traits = productTraits(P, an), plan = planOptions({ name, category, description, traits, cutQ: cq, hasOriginal: !!original, forceCategory }), opt = plan.options[Math.min(optIdx, plan.options.length - 1)];
  const [W, H] = FORMATS[format], tp = textPlan({ name, sub, kit: plan.kit, lang });
  const ad = createAd(mkBrowser, P, an, { W, H, lang, recipe: opt.recipe, kit: plan.kit, lib: lib(), original, name, duration, title: tp.title, sub: tp.sub, cta: tp.cta, detailLabel: tp.detail, price, oldPrice, features, currency });
  const audio = async (D, { music = true } = {}) => { const { audioFromPcm } = await import("../scene/export.js"); const a = buildAudio({ mood: ad.plan.rid, total: ad.total, bounds: ad.bounds, duck: [] }); return audioFromPcm(a, SR, D); };
  return { ad, W, H, plan, opt, cq, audio };
}

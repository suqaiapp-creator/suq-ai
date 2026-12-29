/*
 * محوّل المتصفح لمحرك الوصفات الإبداعية: كل شيء على جهاز المستخدم (Canvas + FontFace)، بلا سيرفر توليد ولا API مدفوع.
 * يستخدم مكتبة خامات إجرائية (مولَّدة بالكود، ترخيصها مملوك) — لا يمس public/studio-lib غير الموثّقة.
 */
import { createAd, createStoryAd, productTraits, cutQuality } from "./engine.js";
import { usableAccent, accentFromLogo, hueOf, brandStyleFor } from "./brandlayer.js";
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

let fontsP = null, fontsFailed = [];
/** خطوط الوصفات (كلها OFL، ملفاتها في public/fonts/templates) إضافةً لخطوط الاستوديو الأساسية */
export function loadRecipeFonts() {
  if (!fontsP) fontsP = (async () => {
    await loadStudioFonts();
    const defs = [["ZLalezar", "Lalezar-Regular.ttf", {}], ["ZahlaCormorant", "Cormorant.ttf", { weight: "300 700" }], ["ZahlaCormorantI", "CormorantItalic.ttf", { weight: "300 700" }], ["ZRuqaa", "ArefRuqaa-Bold.ttf", {}], ["ZRakkas", "Rakkas-Regular.ttf", {}], ["ZMessiri", "ElMessiri.ttf", { weight: "400 700" }], ["ZKufi", "ReemKufi.ttf", { weight: "400 700" }], ["ZCairo", "Cairo.ttf", { weight: "200 900" }], ["ZBebas", "BebasNeue-Regular.ttf", {}], ["ZAnton", "Anton-Regular.ttf", {}], ["ZPlayfair", "PlayfairDisplay.ttf", { weight: "400 900" }]];
    const failed = [], one = async ([fam, file, d]) => { try { const f = new FontFace(fam, `url(/fonts/templates/${file})`, d); await f.load(); document.fonts.add(f); return true; } catch { return false; } };
    for (const df of defs) if (!(await one(df)) && !(await one(df))) failed.push(df[0]); // محاولة ثانية قبل اعتبار الخط ناقصاً
    await document.fonts.ready; fontsFailed = failed;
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
export async function buildBrowserAd({ cut, name, sub = "", lang = "ar", format = "1:1", optIdx = 0, duration = 15, original = null, price = "", oldPrice = "", features = [], currency = "", forceCategory = null, description = "", category = "", seen = [], legacy = false, brand = null, styles = null }) {
  await loadRecipeFonts();
  const img = capBitmap(cut), P = prepProduct(mkBrowser, img), an = analyzeBitmap(img), cq = cutQuality(P);
  const traits = productTraits(P, an), plan = planOptions({ name, category, description, traits, cutQ: cq, hasOriginal: !!original, forceCategory, seen, legacy, styles }), opt = plan.options[Math.min(optIdx, plan.options.length - 1)];
  const [W, H] = FORMATS[format], tp = textPlan({ name, sub, kit: plan.kit, lang });
  const bAcc = brand ? usableAccent(brand.accent || accentFromLogo(mkBrowser, brand.logo)) : null, kit = bAcc ? { ...plan.kit, accent: bAcc, popHue: hueOf(bAcc) } : plan.kit;
  const brandO = brand ? { ...brand, style: brand.style || brandStyleFor(plan.detection.category), accent: bAcc, price: brand.price ?? price, oldPrice: brand.oldPrice ?? oldPrice, currency: brand.currency ?? currency } : null;
  const common = { W, H, lang, kit, lib: lib(), original, name, title: tp.title, sub: tp.sub, cta: tp.cta, detailLabel: tp.detail, price, oldPrice, features, currency, brand: brandO };
  const oi = Math.min(optIdx, plan.options.length - 1), nxt = plan.options[(oi + 1) % plan.options.length].recipe, seedShift = oi * 5;
  const JOINS = ["cross", "blinds", "radial", "curtain", "diag", "split", "grid", "spin"], join = JOINS[(oi + (name || "").length) % JOINS.length];
  const ad = duration === 30
    ? createStoryAd(mkBrowser, P, an, { ...common, recipe: opt.recipe, seedShift }, { ...common, recipe: nxt, altLayout: true, seedShift: seedShift + 1 }, { join })
    : duration === 15 // فصلان بتكوينين مختلفين (نفس النمط): تنوّع داخل الفيديو نفسه
      ? createStoryAd(mkBrowser, P, an, { ...common, recipe: opt.recipe, seedShift, profile: null }, { ...common, recipe: opt.recipe, altLayout: true, seedShift: seedShift + 1 }, { join: JOINS[(oi * 3 + 1 + (name || "").length) % JOINS.length], td: 0.7, profileA: [["open", 2.6], ["hero", 2.7], ["detail", 2.2]], profileB: [["hero", 2], ["macro", 2], ["close", 3.5]] })
      : createAd(mkBrowser, P, an, { ...common, recipe: opt.recipe, duration, seedShift });
  const audio = async (D, { music = true } = {}) => { const { audioFromPcm } = await import("../scene/export.js"); const a = buildAudio({ mood: ad.plan.rid, total: ad.total, bounds: ad.bounds, duck: [], trans: ad.trans }); return audioFromPcm(a, SR, D); };
  const pre = await preflight(ad, W, H);
  return { ad, W, H, plan, opt, cq, audio, preflight: { ...pre, fontsFailed } };
}

/** فحص جاهزية قبل المعاينة/التصدير: يرسم لقطات من منتصف كل مشهد ويتأكد أنها ليست سوداء/فارغة (خطوط/صور/خامات متأخرة)؛ يعيد المحاولة بعد انتظار قصير */
export async function preflight(ad, W, H, { tries = 3 } = {}) {
  const full = mkBrowser(W, H), fx = full.getContext("2d"), sm = mkBrowser(24, Math.max(8, Math.round(24 * H / W))), sx = sm.getContext("2d", { willReadFrequently: true });
  const mids = ad.bounds.map((b, i) => (b + (i ? ad.bounds[i - 1] : 0)) / 2).slice(0, 10); let minLum = 1, spread = 0, ok = false, n = 0;
  for (; n < tries && !ok; n++) {
    minLum = 1; spread = 1; ok = true;
    for (const t of mids) { try { fx.setTransform(1, 0, 0, 1, 0, 0); ad.frame(fx, t); sx.drawImage(full, 0, 0, sm.width, sm.height); } catch { ok = false; minLum = 0; break; }
      const d = sx.getImageData(0, 0, sm.width, sm.height).data; let m = 0, lo = 1, hi = 0; for (let i = 0; i < d.length; i += 4) { const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; m += l; lo = Math.min(lo, l); hi = Math.max(hi, l); } m /= d.length / 4; minLum = Math.min(minLum, m); spread = Math.min(spread, hi - lo);
      if (m < 0.035 || hi - lo < 0.04) { ok = false; break; } }
    if (!ok && n < tries - 1) await new Promise((r) => setTimeout(r, 200));
  }
  return { ok, minLum: +minLum.toFixed(3), tries: n };
}

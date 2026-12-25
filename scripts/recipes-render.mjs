// Creative Recipes: صورة أو فيديو 15 ث من منتج حقيقي مقصوص. محلي بالكامل، بلا خدمات.
// صورة:  node scripts/recipes-render.mjs poster <product> <fmt> <lang> <out.jpg>
// فيديو: node scripts/recipes-render.mjs video  <product> <fmt> <lang> <out.mp4> [fps]
import { register } from "node:module"; import { pathToFileURL } from "node:url"; import path from "node:path"; import fs from "node:fs"; import { spawn } from "node:child_process";
register(pathToFileURL(path.resolve("scripts/lib/scene-loader.mjs")).href);
const { createCanvas, loadImage, GlobalFonts } = await import("@napi-rs/canvas");
const { analyzeProduct } = await import("../lib/studio/scene/analysis.js");
const { registerRecipeFonts } = await import("../lib/studio/recipes/fonts.js");
const { buildAudio, toWav } = await import("../lib/studio/recipes/audio-synth.js");
const core = await import("../lib/studio/identity/core.js"); const { createAd } = await import("../lib/studio/recipes/engine.js");
registerRecipeFonts(GlobalFonts);
const IN = process.env.CUTS || "/tmp/cutlab/out";
export const mk = (w, h) => createCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
// أسماء كما يعرّفها التاجر؛ السطر الوصفي مأخوذ مما هو مكتوب على المنتج نفسه فقط. لا ميزات ولا أسعار.
export const PRODUCTS = {
  chanel: { png: "chanel_base.png", src: "/tmp/cutlab/new/chanel.jpg", name: { ar: "شانيل رقم 5", en: "Chanel N°5" }, sub: { ar: "أو دو بارفان", en: "Eau de Parfum" } },
  daisy: { png: "daisy_base.png", src: "/tmp/cutlab/new/daisy.jpg", name: { ar: "ديزي", en: "Daisy" }, sub: { ar: "مارك جاكوبس", en: "Marc Jacobs" } },
  fruit: { png: "fruit_v4.png", src: "/tmp/cutlab/prep/fruit.jpg", name: { ar: "سلة فواكه", en: "Fruit Basket" } },
  camera: { png: "camera_base.png", src: "/tmp/cutlab/new/camera.jpg", name: { ar: "كاميرا لوميكس", en: "Lumix Camera" } },
  headphones: { png: "headphones_yellow_base.png", src: "/tmp/cutlab/new/headphones_yellow.jpg", name: { ar: "سماعات لاسلكية", en: "Wireless Headphones" } },
  nike: { png: "nike_base.png", src: "/tmp/cutlab/new/nike.jpg", name: { ar: "حذاء نايك", en: "Nike Shoes" } },
  vans: { png: "vans_base.png", src: "/tmp/cutlab/new/vans.jpg", name: { ar: "حذاء فانز", en: "Vans Sneakers" } },
  watch: { png: "watch_base.png", src: "/tmp/cutlab/new/watch.jpg", name: { ar: "ساعة يد", en: "Wrist Watch" } },
  cans: { png: "cans_v5.png", src: "/tmp/cutlab/prep/cans.jpg", name: { ar: "فول مدمس معلب", en: "Canned Fava Beans" } },
  dessert: { png: "dessert_v4.png", src: "/tmp/cutlab/prep/dessert.jpg", name: { ar: "حلوى بالمكسرات", en: "Nut Sweets" } },
  cap: { png: "cap_v5.png", src: "/tmp/cutlab/prep/cap.jpg", name: { ar: "كاب أزياء", en: "Fashion Cap" } },
  ring: { png: "/tmp/zr/syn/ring.png", synthetic: true, name: { ar: "خاتم ذهب بألماس", en: "Gold Diamond Ring" } },
  wheel: { png: "/tmp/zr/syn/wheel.png", synthetic: true, name: { ar: "غطاء مقود سيارة", en: "Car Steering Wheel Cover" } },
  mystery: { png: "cap_v5.png", src: "/tmp/cutlab/prep/cap.jpg", name: { ar: "منتج جديد", en: "New Product" } },
  plant: { png: "plant_v5.png", src: "/tmp/cutlab/prep/plant.jpg", name: { ar: "نبتة ديكور للمنزل", en: "Home Decor Plant" } },
};
const UI = { ar: { cta: "اطلب الآن", detail: "التفاصيل" }, en: { cta: "Order now", detail: "Details" } };
import { planOptions, textPlan } from "../lib/studio/recipes/intel.js";
import { productTraits } from "../lib/studio/recipes/engine.js";
let LIB = null;
/** تلقائي بالكامل: الفئة والعدّة والخيارات الثلاثة من الاسم والصورة فقط */
export async function buildAuto(name, fmt, lang, optIdx = 0, duration = 15) {
  if (!LIB) { const { loadLib } = await import("../lib/studio/recipes/library.js"); LIB = await loadLib(loadImage, path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), mk); }
  const p = PRODUCTS[name], buf = fs.readFileSync(path.isAbsolute(p.png) ? p.png : path.join(IN, p.png)), img = await loadImage(buf), P = core.prepProduct(mk, img), an = await analyzeProduct(buf);
  const { cutQuality } = await import("../lib/studio/recipes/engine.js"); const cq = cutQuality(P), orig = p.src && fs.existsSync(p.src) ? await loadImage(p.src) : null;
  const traits = productTraits(P, an), plan = planOptions({ name: `${p.name.en} ${p.name.ar}`, traits, cutQ: cq, hasOriginal: !!orig, forceCategory: process.env.ZAHLA_CAT || undefined }), opt = plan.options[optIdx], [W, H] = core.FORMATS[fmt];
  const tp = textPlan({ name: p.name[lang], sub: p.sub?.[lang] || "", kit: plan.kit, lang });
  const ad = createAd(mk, P, an, { W, H, lang, recipe: opt.recipe, kit: plan.kit, lib: LIB, original: orig, name, duration, title: tp.title, sub: tp.sub, cta: tp.cta, detailLabel: tp.detail, ...(process.env.ZAHLA_PRICE ? { price: process.env.ZAHLA_PRICE, oldPrice: process.env.ZAHLA_OLD || "", features: (process.env.ZAHLA_FEATS || "").split(",").filter(Boolean) } : {}) });
  return { ad, W, H, plan };
}
export async function build(name, fmt, lang, variant = 0) {
  if (process.env.ZAHLA_LIB && !LIB) { const { loadLib } = await import("../lib/studio/recipes/library.js"); LIB = await loadLib(loadImage, path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), mk); }
  const p = PRODUCTS[name], buf = fs.readFileSync(path.isAbsolute(p.png) ? p.png : path.join(IN, p.png)), img = await loadImage(buf), P = core.prepProduct(mk, img), an = await analyzeProduct(buf);
  const [W, H] = core.FORMATS[fmt];
  const ad = createAd(mk, P, an, { W, H, lang, group: p.group, recipe: process.env.ZAHLA_RECIPE || undefined, name, variant, lib: LIB, title: p.name[lang], sub: p.sub?.[lang] || "", cta: UI[lang].cta, detailLabel: UI[lang].detail });
  return { ad, W, H, an };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let [, , mode, name, fmt, lang, OUT, fps = "30", VAR = "0", DUR = "15"] = process.argv; const t0 = Date.now();
  const AUTO = mode.startsWith("a"); const { ad, W, H, plan } = AUTO ? await buildAuto(name, fmt, lang, +VAR, +DUR) : await build(name, fmt, lang, +VAR); if (AUTO) { mode = mode.slice(1); process.env.ZAHLA_MOOD = plan.kit.mood; console.error(JSON.stringify({ needsConfirm: plan.needsConfirm, category: plan.detection, kit: plan.kit.id, option: plan.options[+VAR] })); } const cv = mk(W, H), c = cv.getContext("2d"), tb = Date.now() - t0;
  if (mode === "poster") { const t1 = Date.now(); ad.poster(c); fs.writeFileSync(OUT, await cv.encode("jpeg", 93)); console.log(JSON.stringify({ name, fmt, lang, buildMs: tb, renderMs: Date.now() - t1, rssMB: Math.round(process.memoryUsage().rss / 1048576), qa: ad.qa() })); }
  else {
    const FPS = +fps, n = Math.round(ad.total * FPS), ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", OUT], { stdio: ["pipe", "inherit", "inherit"] });
    let peak = 0; const t1 = Date.now();
    for (let f = 0; f < n; f++) { ad.frame(c, f / FPS); if (!ff.stdin.write(cv.data())) await new Promise((r) => ff.stdin.once("drain", r)); if (f % 30 === 0) peak = Math.max(peak, process.memoryUsage().rss); }
    ff.stdin.end(); await new Promise((r) => ff.on("close", r));
    { const AM = process.env.ZAHLA_AUDIO || "music"; // music | voice (يتطلب ZAHLA_VOICE=manifest.json) | silent
      if (AM !== "silent") { const vm = AM === "voice" && process.env.ZAHLA_VOICE ? JSON.parse(fs.readFileSync(process.env.ZAHLA_VOICE, "utf8")) : null;
        const au = buildAudio({ mood: process.env.ZAHLA_MOOD || ad.plan.rid, total: ad.total, bounds: ad.bounds, duck: vm ? vm.duck : [] });
        if (vm) { const { voiceTrack } = await import("../lib/studio/voice/index.js"); const v = voiceTrack(vm, ad.total); for (let i = 0; i < v.length && i < au.L.length; i++) { au.L[i] = Math.max(-1, Math.min(1, au.L[i] + v[i] * 0.95)); au.R[i] = Math.max(-1, Math.min(1, au.R[i] + v[i] * 0.95)); } }
        const wav = OUT + ".wav", tmp = OUT + ".mux.mp4"; fs.writeFileSync(wav, toWav(au.L, au.R)); await new Promise((r) => spawn("ffmpeg", ["-y", "-loglevel", "error", "-i", OUT, "-i", wav, "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", tmp]).on("close", r)); fs.renameSync(tmp, OUT); fs.copyFileSync(wav, OUT.replace(/\.mp4$/, ".wav")); fs.unlinkSync(wav); } }
    console.log(JSON.stringify({ name, fmt, lang, variant: +VAR, audio: process.env.ZAHLA_AUDIO || "music", frames: n, buildMs: tb, renderSec: +((Date.now() - t1) / 1000).toFixed(1), msPerFrame: Math.round((Date.now() - t1) / n), peakRssMB: Math.round(peak / 1048576), size: fs.statSync(OUT).size, voiceSlots: ad.voiceSlots }));
  }
}

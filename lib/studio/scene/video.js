/*
 * تسجيل الفيديو الإعلاني في المتصفح (مجاني بالكامل، بدون سيرفر وبدون أي مولد فيديو).
 * نفس خطة الصورة + نفس كود الرسم، لكن مع زمن: مشاهد، حركة كاميرا افتراضية، عمق، انتقالات.
 * الدقة تتكيف مع قدرة الجهاز (1080p ← 720p ← 540p) والمدة (5/10/15 ثانية).
 */
import { drawScene } from "./draw";
import { createStage3D } from "../scene3d/stage3d";
import { drawScene3D } from "../scene3d/render3d";

export const BROWSER_FONTS = {
  bold: '"ZahlaArabicBold","ZahlaEnglishBold","Geeza Pro","Helvetica Neue",Arial,sans-serif',
  regular: '"ZahlaArabicRegular","ZahlaEnglishRegular","Geeza Pro","Helvetica Neue",Arial,sans-serif',
};

let fontsPromise = null;
export function loadStudioFonts() {
  if (typeof document === "undefined" || typeof FontFace === "undefined") return Promise.resolve(false);
  if (!fontsPromise) {
    const defs = [
      ["ZahlaArabicRegular", "NotoSansArabic-Regular.ttf", "400"],
      ["ZahlaArabicBold", "NotoSansArabic-Bold.ttf", "700"],
      ["ZahlaEnglishRegular", "NotoSans-Regular.ttf", "400"],
      ["ZahlaEnglishBold", "NotoSans-Bold.ttf", "700"],
    ];
    fontsPromise = Promise.all(defs.map(async ([family, file, weight]) => {
      const f = new FontFace(family, `url(/fonts/${file})`, { weight });
      await f.load(); document.fonts.add(f);
    })).then(() => true).catch(() => false); // إن فشل التحميل نستخدم خط النظام
  }
  return fontsPromise;
}

export function pickVideoMime() {
  if (typeof MediaRecorder === "undefined") return null;
  const list = ["video/mp4;codecs=avc1.640028", "video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  return list.find((m) => MediaRecorder.isTypeSupported(m)) || null;
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image_load_failed"));
    img.src = src;
  });
}

const makeCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

/** قياس سرعة الجهاز: كم مللي ثانية يحتاج الإطار الواحد بكل دقة */
function benchmark(plan, assets, scaleLevels, fps, use3d) {
  const budget = 1000 / fps;
  for (const level of scaleLevels) {
    const w = Math.round(plan.W * level), h = Math.round(plan.H * level);
    const cv = makeCanvas(w, h); const c = cv.getContext("2d");
    const stage = use3d ? createStage3D(plan, assets.product, { scale: level }) : null;
    if (use3d && !stage) return { level, ms: null, no3d: true };
    const times = [];
    for (let i = 0; i < 6; i++) {
      const t0 = performance.now();
      c.setTransform(level, 0, 0, level, 0, 0);
      if (stage) { drawScene3D(c, plan, assets, stage, 0.5 + i * 0.4, 5); c.getImageData(0, 0, 1, 1); } else drawScene(c, plan, assets, 0.5 + i * 0.4, 5);
      times.push(performance.now() - t0);
    }
    stage?.dispose();
    times.sort((a, b) => a - b);
    const med = times[3];
    if (med < budget * 0.8) return { level, ms: med, no3d: false };
  }
  return { level: scaleLevels[scaleLevels.length - 1], ms: null, no3d: false };
}

/**
 * options: { plan, productUrl, logoUrl, seconds: 5|10|15, fps, onProgress }
 * يرجع { blob, mime, width, height, seconds }
 */
export async function recordSceneVideo({ plan, productUrl, logoUrl = null, seconds = 5, fps = 30, onProgress = () => {}, forceLevel = null }) {
  const mime = pickVideoMime();
  if (!mime) throw new Error("no_media_recorder");
  await loadStudioFonts();
  const [product, logo] = await Promise.all([loadImage(productUrl), logoUrl ? loadImage(logoUrl).catch(() => null) : null]);
  const assets = { product, logo, fonts: BROWSER_FONTS, makeCanvas, cache: null, maxZoom: 1.3 };

  // الدقة: نحاول 1080 عرضاً ثم ننزل إن كان الجهاز بطيئاً
  const levels = [1, 0.667, 0.5];
  let use3d = plan.engine3d !== false;
  let bench = benchmark(plan, assets, levels, fps, use3d);
  if (bench.no3d) { use3d = false; bench = benchmark(plan, assets, levels, fps, false); }
  const level = forceLevel || bench.level;
  const width = Math.round(plan.W * level), height = Math.round(plan.H * level);
  assets.maxZoom = Math.min(1.6, Math.max(1.0, (product.naturalWidth || product.width) / (plan.product.dw * level)));
  // الجهاز البطيء لا يُعطى فيديو طويلاً
  const D = bench.ms == null && seconds > 5 ? 5 : (level < 1 && seconds > 10 ? 10 : seconds);

  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const stage = use3d ? createStage3D(plan, product, { scale: level }) : null;
  if (!canvas.captureStream) throw new Error("no_capture_stream");
  const bitrate = level >= 1 ? 9_000_000 : level > 0.6 ? 5_500_000 : 3_500_000;
  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate });
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

  return await new Promise((resolve, reject) => {
    recorder.onerror = () => reject(new Error("record_failed"));
    recorder.onstop = () => { stage?.dispose(); resolve({ engine: stage ? "3d" : "2d", blob: new Blob(chunks, { type: mime.split(";")[0] }), mime: mime.split(";")[0], width, height, seconds: D }); };
    const draw = (t) => { ctx.setTransform(level, 0, 0, level, 0, 0); if (stage && !stage.lost) drawScene3D(ctx, plan, assets, stage, t, D); else drawScene(ctx, plan, assets, t, D); };
    draw(0);
    const start = performance.now();
    recorder.start(250);
    const tick = (now) => {
      const t = (now - start) / 1000;
      draw(Math.min(t, D));
      onProgress(Math.min(1, t / D));
      if (t >= D + 0.15) { try { recorder.stop(); } catch (e) { reject(e); } }
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** صورة ثابتة بالمحرك ثلاثي الأبعاد (عند الدعم) بدقة الخطة كاملة؛ ترجع null عند عدم توفر WebGL2 فيُستخدم تصميم السيرفر */
export async function renderStill3D({ plan, productImage, logoUrl = null }) {
  try {
    if (plan.engine3d === false) return null;
    await loadStudioFonts();
    const logo = logoUrl ? await loadImage(logoUrl).catch(() => null) : null;
    const assets = { product: productImage, logo, fonts: BROWSER_FONTS, makeCanvas, cache: null, maxZoom: 1.2 };
    const stage = createStage3D(plan, productImage, { scale: 1 });
    if (!stage) return null;
    const cv = makeCanvas(plan.W, plan.H), c = cv.getContext("2d");
    drawScene3D(c, plan, assets, stage, null, 5);
    stage.dispose();
    const blob = await new Promise((res) => cv.toBlob(res, "image/png"));
    if (!blob) return null;
    return { blob, url: URL.createObjectURL(blob), width: plan.W, height: plan.H };
  } catch { return null; }
}

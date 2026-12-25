/*
 * تسجيل الفيديو الإعلاني في المتصفح (مجاني بالكامل، بدون سيرفر وبدون أي مولد فيديو).
 * نفس خطة الصورة + نفس كود الرسم، لكن مع زمن: مشاهد، حركة كاميرا افتراضية، عمق، انتقالات.
 * الدقة تتكيف مع قدرة الجهاز (1080p ← 720p ← 540p) والمدة (5/10/15 ثانية).
 */
import { drawScene } from "./draw";
import { createStage3D } from "../scene3d/stage3d";
import { drawScene3D } from "../scene3d/render3d";
import { buildSoundtrack } from "./audio";
import { shotsFor } from "./draw";
import { TPL_FONT_FILES, FACE_STACKS } from "./fontstack";
import { createCampaignRenderer, campaignShots, CAMPAIGN_SECONDS } from "./campaign";

export const BROWSER_FONTS = {
  bold: '"ZahlaArabicBold","ZahlaEnglishBold","Geeza Pro","Helvetica Neue",Arial,sans-serif',
  regular: '"ZahlaArabicRegular","ZahlaEnglishRegular","Geeza Pro","Helvetica Neue",Arial,sans-serif',
  faces: FACE_STACKS, // نفس خطوط الهويات والسيرفر حرفياً: المعاينة = الصورة = الفيديو المصدَّر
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
    // خطوط الهويات: اختيارية لكل ملف (غياب ملف لا يوقف البقية، ويرجع القالب للخط الأساسي كما في السيرفر)
    const tpl = Promise.all(TPL_FONT_FILES.map(async ([file, family]) => {
      try { const f = new FontFace(family, `url(/fonts/templates/${file})`, { weight: "400 900" }); await f.load(); document.fonts.add(f); return true; } catch { return false; }
    }));
    fontsPromise = Promise.all([fontsPromise, tpl]).then(([a]) => a);
  }
  return fontsPromise;
}

export function pickVideoMime() {
  if (typeof MediaRecorder === "undefined") return null;
  const list = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1.640028", "video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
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

export const STUDIO_BUILD = "studio-v3.2";

/* مستويات جودة المسرح ثلاثي الأبعاد: الملف النهائي يبقى 1080 ما أمكن، وما يتغير هو عمق حساب المشهد (دقة الرسم الداخلية وعدد عينات الظل) */
const TIERS = [{ stage: 1, ks: 14 }, { stage: 0.75, ks: 10 }, { stage: 0.6, ks: 6 }, { stage: 0.5, ks: 4 }];

function bench(plan, assets, out, tier, use3d) {
  const cv = makeCanvas(Math.round(plan.W * out), Math.round(plan.H * out)); const c = cv.getContext("2d", { willReadFrequently: false });
  const stage = use3d ? createStage3D(plan, assets.product, { scale: tier.stage * out, samples: tier.ks }) : null;
  if (use3d && !stage) return { fail: createStage3D.lastError || "stage_failed" };
  const times = [];
  for (let i = 0; i < 8; i++) {
    const t0 = performance.now();
    c.setTransform(out, 0, 0, out, 0, 0);
    if (stage) { drawScene3D(c, plan, assets, stage, 0.4 + i * 0.5, 5); c.getImageData(0, 0, 1, 1); } else drawScene(c, plan, assets, 0.4 + i * 0.5, 5);
    if (i >= 2) times.push(performance.now() - t0);
  }
  const gpu = stage?.gpu; stage?.dispose();
  times.sort((a, b) => a - b);
  return { ms: times[Math.floor(times.length / 2)], gpu };
}

/**
 * options: { plan, productUrl, logoUrl, seconds, fps, onProgress, quality: "auto"|"1080"|"720", audioCtx, music, sfx }
 * يرجع { blob, mime, width, height, seconds, diag } — diag يشرح المحرك المستخدم فعلياً ودقة الملف وسبب أي مسار احتياطي
 */
export async function recordSceneVideo({ plan, plans = null, musicLevel = 1, productUrl, logoUrl = null, seconds = 5, fps = 30, onProgress = () => {}, quality = "auto", audioCtx = null, music = false, sfx = false, voice = null }) {
  const mime = pickVideoMime();
  if (!mime) throw new Error("no_media_recorder");
  await loadStudioFonts();
  const [product, logo] = await Promise.all([loadImage(productUrl), logoUrl ? loadImage(logoUrl).catch(() => null) : null]);
  const assets = { product, logo, fonts: BROWSER_FONTS, makeCanvas, cache: null, maxZoom: 1.3 };
  const diag = { build: STUDIO_BUILD, engine: "3d", reason: null, gpu: null, requested: quality, tried: [] };

  // ---- اختيار المحرك ومستوى الجودة ----
  let use3d = plan.engine3d !== false, out = quality === "720" ? 0.667 : 1, tier = TIERS[0], ms = null;
  const budget = 1000 / fps;
  const search = () => {
    for (const lvl of quality === "720" ? [0.667] : [1, 0.667, 0.5]) {
      for (const tr of (use3d ? TIERS : [TIERS[0]])) {
        const r = bench(plan, assets, lvl, tr, use3d);
        if (r.fail) return { fail: r.fail };
        diag.tried.push(`${Math.round(plan.W * lvl)}px·q${use3d ? tr.stage : "2d"}:${Math.round(r.ms)}ms`);
        diag.gpu = r.gpu || diag.gpu;
        // نقبل أول مستوى يعطي ≥ 20 إطاراً/ث على الأقل؛ الأفضلية للدقة 1080 مع خفض عمق المشهد
        if (r.ms <= (lvl === 1 ? 50 : 42) && (lvl < 1 || r.ms <= 50)) return { lvl, tr, ms: r.ms };
        if (quality === "1080" && tr === TIERS[TIERS.length - 1] && lvl === 1) return { lvl, tr, ms: r.ms };
      }
    }
    return { lvl: 0.5, tr: TIERS[TIERS.length - 1], ms: null };
  };
  let pick = search();
  if (pick.fail) { use3d = false; diag.engine = "2d-fallback"; diag.reason = `webgl: ${pick.fail}`; pick = search(); }
  out = pick.lvl; tier = pick.tr; ms = pick.ms;
  if (use3d && out < 1) diag.reason = diag.reason || `slow_device: 1080 needs >50ms/frame (${diag.tried.join(", ")})`;
  const width = Math.round(plan.W * out), height = Math.round(plan.H * out);
  assets.maxZoom = Math.min(1.6, Math.max(1.0, (product.naturalWidth || product.width) / (plan.product.dw * out)));
  const D = seconds; // لا نقصّ المدة بصمت أبداً: الجهاز البطيء يخفّض جودة المشهد فقط ويُعلَن ذلك في المعلومات
  const campaign = Array.isArray(plans) && plans.length > 0 && CAMPAIGN_SECONDS.includes(D);

  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const renderer = createCampaignRenderer({ plans: campaign ? plans : [plan], product, logo, fonts: BROWSER_FONTS, makeCanvas, D, scale: out, samples: tier.ks, stageScale: use3d ? tier.stage : 0.5, single: !campaign });
  diag.engine = use3d ? "3d-webgl2" : "2d-canvas"; diag.stageScale = use3d ? tier.stage : null; diag.shadowSamples = use3d ? tier.ks : null; diag.scenes = renderer.timeline.length;
  diag.canvas = `${width}×${height}`; diag.benchMs = ms == null ? null : Math.round(ms);
  if (!canvas.captureStream) throw new Error("no_capture_stream");
  const bitrate = out >= 1 ? 9_000_000 : out > 0.6 ? 5_500_000 : 3_500_000;
  const stream = canvas.captureStream(fps);
  try { const s = stream.getVideoTracks()[0].getSettings(); diag.track = `${s.width || "?"}×${s.height || "?"}@${Math.round(s.frameRate || 0)}`; } catch {}
  const shots = campaign ? campaignShots(D, plan.motion) : shotsFor(D, null, plan.motion);
  let sound = null;
  if (audioCtx && (music || sfx || voice?.clips?.length)) {
    try { sound = buildSoundtrack(audioCtx, D, shots, { music, sfx, voice, defer: true, level: musicLevel }); sound.stream.getAudioTracks().forEach((t) => stream.addTrack(t)); diag.audio = [music && "music", sfx && "sfx", voice?.clips?.length && `voice×${voice.clips.length}`].filter(Boolean).join("+") + " (local)"; } catch (e) { diag.audio = "failed: " + (e?.message || e); }
  } else diag.audio = "off";
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate });
  diag.mime = mime; diag.bitrate = bitrate;
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

  const res = await new Promise((resolve, reject) => {
    recorder.onerror = () => reject(new Error("record_failed"));
    recorder.onstop = () => { renderer.dispose(); sound?.dispose(); resolve(new Blob(chunks, { type: mime.split(";")[0] })); };
    let frames = 0;
    const draw = (t) => { renderer.frame(ctx, t); frames++; };
    draw(0);
    recorder.start(250);
    sound?.begin(); // جدولة الصوت لحظة بدء التسجيل لضمان التزامن مع الصورة
    const start = performance.now();
    const tick = (now) => {
      const t = (now - start) / 1000;
      draw(Math.min(t, D));
      onProgress(Math.min(1, t / D));
      if (t >= D + 0.15) { diag.fps = Math.round(frames / ((now - start) / 1000)); try { recorder.stop(); } catch (e) { reject(e); } }
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  diag.gpu = renderer.gpu || diag.gpu; if (renderer.fallback2d) diag.reason = (diag.reason ? diag.reason + "; " : "") + "webgl_unavailable_for_some_scene";
  if (renderer.lost) diag.reason = (diag.reason ? diag.reason + "; " : "") + "webgl_context_lost_midway";
  // تحقق فعلي من أبعاد الملف الناتج (وليس الأبعاد المطلوبة فقط)
  diag.file = await probeVideoSize(res);
  return { blob: res, mime: mime.split(";")[0], width, height, seconds: D, diag };
}

function probeVideoSize(blob) {
  return new Promise((resolve) => {
    try {
      const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "metadata";
      const url = URL.createObjectURL(blob);
      const done = (r) => { URL.revokeObjectURL(url); resolve(r); };
      v.onloadedmetadata = () => done(`${v.videoWidth}×${v.videoHeight}`);
      v.onerror = () => done("unreadable");
      setTimeout(() => done("timeout"), 4000);
      v.src = url;
    } catch { resolve("n/a"); }
  });
}

export function diagText(d, ar = true) {
  if (!d) return "";
  const eng = d.engine === "3d-webgl2" ? "3D · WebGL2" : d.engine === "2d-canvas" || d.engine === "2d-fallback" ? (ar ? "⚠ المحرك الاحتياطي 2D" : "⚠ fallback 2D engine") : d.engine;
  return [eng, d.gpu ? `GPU: ${d.gpu}` : null, `${ar ? "ملف" : "file"}: ${d.file || d.canvas}`, d.fps ? `${d.fps}fps` : null, d.stageScale != null ? `q${d.stageScale}/s${d.shadowSamples}` : null, d.audio && d.audio !== "off" ? d.audio : null, d.reason ? `${ar ? "السبب" : "reason"}: ${d.reason}` : null, d.build].filter(Boolean).join(" · ");
}

/** صورة ثابتة بالمحرك ثلاثي الأبعاد (عند الدعم) بدقة الخطة كاملة؛ ترجع null عند عدم توفر WebGL2 فيُستخدم تصميم السيرفر */
export async function renderStill3D({ plan, productImage, logoUrl = null }) {
  try {
    if (plan.engine3d === false) return { fallback: true, reason: "disabled_in_plan" };
    await loadStudioFonts();
    const logo = logoUrl ? await loadImage(logoUrl).catch(() => null) : null;
    const assets = { product: productImage, logo, fonts: BROWSER_FONTS, makeCanvas, cache: null, maxZoom: 1.2 };
    const stage = createStage3D(plan, productImage, { scale: 1 });
    if (!stage) return { fallback: true, reason: createStage3D.lastError || "stage_failed" };
    const cv = makeCanvas(plan.W, plan.H), c = cv.getContext("2d");
    drawScene3D(c, plan, assets, stage, null, 5);
    stage.dispose();
    const blob = await new Promise((res) => cv.toBlob(res, "image/png"));
    if (!blob) return { fallback: true, reason: "toBlob_failed" };
    return { blob, url: URL.createObjectURL(blob), width: plan.W, height: plan.H, gpu: stage.gpu };
  } catch (e) { return { fallback: true, reason: "exception: " + (e?.message || e) }; }
}

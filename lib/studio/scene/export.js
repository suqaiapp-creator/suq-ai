/*
 * تصدير الفيديو النهائي بدقة ثابتة (WebCodecs + mp4-muxer، مجاني ويعمل على الجهاز).
 * الفرق عن المسجِّل الحي (MediaRecorder): الإطارات تُصيَّر واحداً واحداً بالزمن الدقيق (i/fps) وتُرمَّز بلا اعتماد على سرعة الجهاز،
 * فلا يُخفَّض المقاس ولا عمق المشهد لأن الجهاز بطيء — الجهاز البطيء ينتظر أطول فقط. الصوت يُصيَّر بـ OfflineAudioContext ويُزامَن بالتصميم.
 * ما لا يدعمه الجهاز يُرفض بسبب صريح (export_unsupported:<reason>) فتختار الواجهة المسار القديم وتُعلم التاجر بذلك؛ لا تخفيض صامت.
 */
import { Muxer, ArrayBufferTarget } from "mp4-muxer";
import { fixAudioMeta } from "./aacconfig";
import { drawScene } from "./draw";
import { shotsFor } from "./draw";
import { createStage3D } from "../scene3d/stage3d";
import { drawScene3D } from "../scene3d/render3d";
import { buildSoundtrack } from "./audio";
import { BROWSER_FONTS, loadStudioFonts, loadImage } from "./video";
import { validateExport } from "./mp4check";
import { spsSizeFromAvcC } from "./sps";
import { createCampaignRenderer, campaignShots, CAMPAIGN_SECONDS, sceneCountFor as campaignCount } from "./campaign";

export const AUDIO_CEILING_DB = -1.5; // سقف القمة قبل الترميز: AAC قد يتجاوز القمة الأصلية بنحو 0.5–1 dB، فنترك هامشاً

const VCODECS = ["avc1.640032", "avc1.640028", "avc1.4d0028", "avc1.42E028"]; // High 5.0/4.0 ← Main ← Baseline
const makeCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const bitrateFor = (w, h, seconds = 0) => {
  const px = w * h, base = px >= 1.9e6 ? 12_000_000 : px >= 1.1e6 ? 9_000_000 : 6_000_000;
  // ميزانية حجم الملف (≈36MB) لمدد طويلة (30ث): نخفّض معدل البت فقط — الدقة تبقى كما طُلبت ولا تُخفَّض أبداً
  return seconds > 15 ? Math.min(base, Math.floor((36 * 1048576 * 8) / seconds) - 200_000) : base;
};

/** هل يستطيع هذا الجهاز تصدير w×h بالكامل (فيديو H.264 + صوت)؟ يرجع {ok, vcodec, acodec, reason} */
export async function exportSupport(w, h, { needAudio = true } = {}) {
  try {
    if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return { ok: false, reason: "no_webcodecs" };
    if (needAudio && (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined" || typeof OfflineAudioContext === "undefined")) return { ok: false, reason: "no_audio_encoder" };
    let vcodec = null;
    for (const c of VCODECS) { const r = await VideoEncoder.isConfigSupported({ codec: c, width: w, height: h, bitrate: bitrateFor(w, h), framerate: 30 }).catch(() => null); if (r?.supported) { vcodec = c; break; } }
    if (!vcodec) return { ok: false, reason: "no_h264_encoder" };
    let acodec = null;
    if (needAudio) {
      // AAC-LC فقط: Opus داخل MP4 لا يعمل في تطبيق الصور/iMessage على الآيفون؛ لا رجوع صامت له. غياب AAC ← no_audio_encoder فيقرّر التاجر في الواجهة
      for (const c of ["mp4a.40.2"]) { const r = await AudioEncoder.isConfigSupported({ codec: c, sampleRate: 48000, numberOfChannels: 2, bitrate: 160_000 }).catch(() => null); if (r?.supported) { acodec = c; break; } }
      if (!acodec) return { ok: false, reason: "no_audio_encoder" };
    }
    return { ok: true, vcodec, acodec };
  } catch (e) { return { ok: false, reason: "support_check_failed" }; }
}

async function renderAudio(D, shots, { music, sfx, voice, level = 1 }) {
  const sr = 48000, oc = new OfflineAudioContext(2, Math.ceil(D * sr), sr);
  buildSoundtrack(oc, D, shots, { music, sfx, voice, level, destination: oc.destination, lead: 0 });
  return limitPeak(await oc.startRendering());
}
/** سقف القمة قبل الترميز (مشترك بين الصوت المُصيَّر والصوت المخصص) */
function limitPeak(buf) {
  // لا نعتمد على DynamicsCompressor كليميتر مضمون: نقيس القمة الفعلية (مع تقدير بين العينات) ونخفض الكسب إن تجاوز السقف
  let peak = 0;
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]); if (a > peak) peak = a;
      if (i > 1 && i < d.length - 1) { const m = Math.abs((-d[i - 2] + 9 * d[i - 1] + 9 * d[i] - d[i + 1]) / 16); if (m > peak) peak = m; } // تقدير القمة بين العينات (نقطة المنتصف)
    }
  }
  const ceil = Math.pow(10, AUDIO_CEILING_DB / 20); let gain = 1;
  if (peak > ceil) { gain = ceil / peak; for (let ch = 0; ch < buf.numberOfChannels; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] *= gain; } }
  buf.__peakDb = +(20 * Math.log10(Math.max(peak * gain, 1e-9))).toFixed(2); buf.__gainDb = +(20 * Math.log10(gain)).toFixed(2);
  return buf;
}

/** صوت جاهز (Float32 L/R بمعدل srcRate) → AudioBuffer 48k عبر OfflineAudioContext (إعادة أخذ عينات دقيقة) + سقف القمة */
export async function audioFromPcm({ L, R }, srcRate, seconds) {
  const sr = 48000, oc = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr), ab = oc.createBuffer(2, L.length, srcRate);
  ab.copyToChannel(L, 0); ab.copyToChannel(R || L, 1);
  const src = oc.createBufferSource(); src.buffer = ab; src.connect(oc.destination); src.start(0);
  return limitPeak(await oc.startRendering());
}

async function encodeAudio(buf, acodec, muxer) {
  let err = null;
  const enc = new AudioEncoder({ output: (chunk, meta) => { if (err) return; try { muxer.addAudioChunk(chunk, acodec === "opus" ? meta : fixAudioMeta(meta, { sampleRate: buf.sampleRate, channels: 2 })); } catch (e) { err = e; } }, error: (e) => { err = e; } });
  enc.configure({ codec: acodec, sampleRate: buf.sampleRate, numberOfChannels: 2, bitrate: 160_000 });
  const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L, step = 4800;
  for (let o = 0; o < buf.length; o += step) {
    const n = Math.min(step, buf.length - o), data = new Float32Array(n * 2); data.set(L.subarray(o, o + n), 0); data.set(R.subarray(o, o + n), n);
    const ad = new AudioData({ format: "f32-planar", sampleRate: buf.sampleRate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(o / buf.sampleRate * 1e6), data });
    enc.encode(ad); ad.close(); if (err) break;
    while (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 1));
  }
  try { await enc.flush(); } catch (e) { err = err || e; } try { enc.close(); } catch {}
  if (err) throw (err?.name === "AacConfigError" ? new Error(`export_invalid:${err.message}`) : err);
}

function probe(blob) {
  return new Promise((resolve) => {
    try {
      const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "metadata"; const url = URL.createObjectURL(blob);
      const done = (r) => { URL.revokeObjectURL(url); resolve(r); };
      v.onloadedmetadata = () => done({ w: v.videoWidth, h: v.videoHeight, d: v.duration }); v.onerror = () => done(null); setTimeout(() => done(null), 5000); v.src = url;
    } catch { resolve(null); }
  });
}

/**
 * options: { plan, productUrl, logoUrl, seconds, fps=30, onProgress(0..1), music, sfx, voice, signal }
 * يرجع { blob, mime, width, height, seconds, diag } والمقاس = plan.W × plan.H تماماً (أو يرمي خطأ).
 */
export async function exportSceneVideo({ plan, plans = null, musicLevel = 1, productUrl, logoUrl = null, seconds = 5, fps = 30, onProgress = () => {}, music = false, sfx = false, voice = null, signal = null, renderer: customRenderer = null, customAudio = null }) {
  const campaign = !customRenderer && Array.isArray(plans) && plans.length > 0 && CAMPAIGN_SECONDS.includes(seconds);
  const W = plan.W, H = plan.H, D = seconds, N = Math.round(D * fps), wantAudio = !!(music || sfx || voice?.clips?.length || customAudio);
  const sup = await exportSupport(W, H, { needAudio: wantAudio });
  if (!sup.ok) throw new Error("export_unsupported:" + sup.reason);
  await loadStudioFonts();
  // renderer مخصص (قوالب الاستوديو المتكامل): كائن { frame(ctx,t), dispose() } يرسم بمقاس plan.W×plan.H؛ بقية خط التصدير (الصوت، الترميز، الفحص) كما هي
  const [product, logo] = customRenderer ? [null, null] : await Promise.all([loadImage(productUrl), logoUrl ? loadImage(logoUrl).catch(() => null) : null]);
  const diag = { build: "export-v2", engine: "3d-webgl2", reason: null, mode: "webcodecs-offline", vcodec: sup.vcodec, acodec: sup.acodec, target: `${W}×${H}`, fps, scenes: campaign ? Math.min(plans.length, campaignCount(D)) : 1 };
  const canvas = makeCanvas(W, H), ctx = canvas.getContext("2d");
  // أعلى جودة دائماً في التصدير: الوقت لا يهم. الحملة = عدة مشاهد بانتقالات؛ وإلا مشهد واحد كما كان
  const renderer = customRenderer || createCampaignRenderer({ plans: campaign ? plans : [plan], product, logo, fonts: BROWSER_FONTS, makeCanvas, D, scale: 1, samples: 14, stageScale: 1, single: !campaign });
  const shots = campaign ? campaignShots(D, plan.motion) : shotsFor(D, null, plan.motion);

  diag.canvas = `${canvas.width}×${canvas.height}`; diag.encoderConfig = `${W}×${H}`;
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({ target, fastStart: "in-memory", video: { codec: "avc", width: W, height: H, frameRate: fps }, ...(wantAudio ? { audio: { codec: sup.acodec === "opus" ? "opus" : "aac", numberOfChannels: 2, sampleRate: 48000 } } : {}) });
  let venc = null, verr = null;
  try {
    venc = new VideoEncoder({ output: (chunk, meta) => { if (!diag.encoderCoded && meta?.decoderConfig) { diag.encoderCoded = `${meta.decoderConfig.codedWidth}×${meta.decoderConfig.codedHeight}`; try { const z = spsSizeFromAvcC(meta.decoderConfig.description); if (z) diag.spsSize = `${z.w}×${z.h}`; } catch {} } muxer.addVideoChunk(chunk, meta); }, error: (e) => { verr = e; } });
    venc.configure({ codec: sup.vcodec, width: W, height: H, bitrate: bitrateFor(W, H, D), framerate: fps, latencyMode: "quality", avc: { format: "avc" } });
    const t0 = performance.now();
    for (let i = 0; i < N; i++) {
      if (signal?.aborted) throw new Error("aborted");
      if (verr) throw verr;
      const t = Math.min(i / fps, D);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      renderer.frame(ctx, t);
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      venc.encode(frame, { keyFrame: i % (fps * 2) === 0 }); frame.close();
      while (venc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 1));
      onProgress(Math.min(0.9, (i + 1) / N * 0.9));
      if (i % 3 === 0) await new Promise((r) => setTimeout(r, 0)); // يترك للواجهة فرصة الرسم ولا يجمّد الصفحة
    }
    await venc.flush(); venc.close(); venc = null; if (verr) throw verr;
    diag.renderMs = Math.round(performance.now() - t0);
    diag.gpu = renderer.gpu; if (renderer.fallback2d) { diag.engine = "2d-canvas"; diag.reason = "webgl_unavailable_for_some_scene"; }
    if (renderer.lost) diag.reason = (diag.reason ? diag.reason + "; " : "") + "webgl_context_lost_midway";
    if (wantAudio) { const buf = customAudio ? await customAudio(D) : await renderAudio(D, shots, { music, sfx, voice, level: musicLevel }); diag.audioPeakDb = buf.__peakDb; diag.audioGainDb = buf.__gainDb; onProgress(0.95); await encodeAudio(buf, sup.acodec, muxer); diag.audio = customAudio ? "custom(music+fx)" : [music && "music", sfx && "sfx", voice?.clips?.length && `voice×${voice.clips.length}`].filter(Boolean).join("+"); } else diag.audio = "off";
    muxer.finalize();
  } finally { try { venc?.close(); } catch {} renderer.dispose(); }
  const blob = new Blob([target.buffer], { type: "video/mp4" });
  const pr = await probe(blob);
  diag.file = pr ? `${pr.w}×${pr.h}` : "unreadable";
  diag.probe = diag.file;
  if (diag.spsSize && diag.spsSize !== `${W}×${H}`) throw new Error(`export_size_mismatch:sps ${diag.spsSize}≠${W}×${H}`); // المرمّز نفسه أنتج مقاساً مختلفاً
  if (diag.canvas !== `${W}×${H}`) throw new Error(`export_size_mismatch:canvas ${diag.canvas}≠${W}×${H}`);
  if (!pr || pr.w !== W || pr.h !== H) throw new Error(`export_size_mismatch:${diag.file}≠${W}×${H}`); // لا نسلّم ملفاً بمقاس غير المطلوب
  // فحص بنية الملف النهائي: الأبعاد الفعلية + مسار الصوت + المدة + تزامن الصوت مع الفيديو — قبل إعلان النجاح
  const chk = validateExport(await blob.arrayBuffer(), { width: W, height: H, seconds: D, wantAudio });
  diag.check = chk.info; diag.checkIssues = chk.issues;
  if (!chk.ok) throw new Error("export_invalid:" + chk.issues.join(","));
  try { const m = performance.memory; if (m) diag.heapMB = Math.round(m.usedJSHeapSize / 1048576); if (navigator.deviceMemory) diag.deviceMemGB = navigator.deviceMemory; } catch {}
  diag.fileMB = +(blob.size / 1048576).toFixed(1); diag.bytes = blob.size;
  try { const h = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer())); diag.sha = [...h].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 12); } catch {}
  onProgress(1);
  return { blob, mime: "video/mp4", width: W, height: H, seconds: D, diag };
}

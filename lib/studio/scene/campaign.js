/*
 * مُركّب الحملة: يحوّل خطط المشاهد (plans) إلى إعلان واحد متعدد المشاهد (5/10/15/30 ثانية) بانتقال دفع مع تمويه حركة.
 * نفس محرك المشاهد الحالي (drawScene3D) لكل مشهد؛ لا مولدات فيديو ولا خدمات مدفوعة. يُستخدم في المعاينة والتصدير بنفس الكود.
 * المدة 5 ثوانٍ = مشهد واحد بالسلوك السابق تماماً (بلا تلاشٍ ولا انتقال).
 */
import { drawScene } from "./draw";
import { shotsFor } from "./draw";
import { createStage3D } from "../scene3d/stage3d";
import { drawScene3D } from "../scene3d/render3d";

export const CAMPAIGN_SECONDS = [5, 10, 15, 30];
export const SCENES_PER_DURATION = { 5: 1, 10: 2, 15: 3, 30: 4 };
export const TRANSITION_S = 0.5;
export const ROLES_BY_COUNT = { 1: [null], 2: ["intro", "offer"], 3: ["intro", "features", "offer"], 4: ["intro", "detail", "features", "offer"] };
export const ROLE_PLAN_INDEX = { intro: 0, detail: 1, features: 2, offer: 3 };
const COMP_CYCLE = ["hero", "split", "behind", "hero"];

export const sceneCountFor = (D) => SCENES_PER_DURATION[D] || (D >= 25 ? 4 : D >= 12 ? 3 : D >= 7 ? 2 : 1);

/** جدول المشاهد: لكل مشهد بداية ومدة تشغيل (يمتد نصف ثانية فوق المشهد التالي لعمل الانتقال) */
export function campaignTimeline(D, count = null) {
  const n = count || sceneCountFor(D), step = D / n;
  return Array.from({ length: n }, (_, i) => ({ i, start: i * step, step, Ds: i < n - 1 ? step + TRANSITION_S : step }));
}

/** لقطات الصوت على الزمن الكلي: تُلصق لقطات كل مشهد بإزاحته؛ زر الشراء الصوتي فقط في لقطة البطل الأخيرة */
export function campaignShots(D, motion = null) {
  const tl = campaignTimeline(D), out = [], roles = ROLES_BY_COUNT[tl.length] || [];
  tl.forEach((s, i) => {
    const last = i === tl.length - 1;
    shotsFor(s.Ds, roles[i] || null, motion).forEach((sh, k) => {
      const o = { ...sh, start: sh.start + s.start, end: sh.end + s.start };
      if (k === 0 && i > 0) o.trans = "whip";
      out.push(o);
    });
  });
  return out;
}

/** فتحات التعليق الصوتي المستقبلية (لا محرك صوت هنا): نافذة لكل مشهد لا تتجاوز 6.5 ثانية */
export function voiceSlots(D) {
  return campaignTimeline(D).map((s) => ({ scene: s.i, start: +(s.start + 0.4).toFixed(2), maxLen: +Math.min(6.5, s.step - 0.8).toFixed(2) }));
}

export const COMPOSITION_CYCLE = COMP_CYCLE;

const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/**
 * options: { plans, product(Image/Bitmap), logo, fonts, makeCanvas, D, scale=1, samples=14, stageScale=1 }
 * frame(ctx, t) يرسم إطار الحملة عند الزمن t على ctx (مقاس الخطة × scale).
 */
export function createCampaignRenderer({ plans, product, logo = null, fonts, makeCanvas, D, scale = 1, samples = 14, stageScale = 1, single = false }) {
  const tl = campaignTimeline(D, single ? 1 : null), n = tl.length;
  const W0 = plans[0].W, H0 = plans[0].H, W = Math.round(W0 * scale), H = Math.round(H0 * scale);
  const pw = product.naturalWidth || product.width || 1000;
  const slots = tl.map((s, i) => {
    const roles = ROLES_BY_COUNT[n] || [];
    const role = roles[i] || null, pi = role ? Math.min(ROLE_PLAN_INDEX[role], plans.length - 1) : 0;
    const plan = { ...plans[pi], role };
    const assets = { product, logo, fonts, makeCanvas, cache: null, maxZoom: Math.min(1.6, Math.max(1.0, pw / (plan.product.dw * scale))) };
    return { s, plan, assets, stage: null, tried: false, lost: false };
  });
  let gpu = null, fallback2d = false;
  const ensure = (k) => {
    const sl = slots[k]; if (sl.done) { sl.done = false; sl.tried = false; }
    if (sl.stage || sl.tried) return sl;
    sl.tried = true;
    if (sl.plan.engine3d !== false) {
      sl.stage = createStage3D(sl.plan, product, { scale: stageScale * scale, samples });
      if (!sl.stage) fallback2d = true; else gpu = sl.stage.gpu || gpu;
    } else fallback2d = true;
    return sl;
  };
  const release = (k) => { const sl = slots[k]; try { sl.stage?.dispose(); } catch {} sl.stage = null; sl.tried = false; sl.done = true; };
  const A = n > 1 ? makeCanvas(W, H) : null, B = n > 1 ? makeCanvas(W, H) : null, M = n > 1 ? makeCanvas(W, H) : null;

  const drawInto = (ctx, k, t, S) => {
    const sl = ensure(k);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const lt = Math.min(Math.max(0, t - sl.s.start), sl.s.Ds);
    if (sl.stage && !sl.stage.lost) drawScene3D(ctx, sl.plan, sl.assets, sl.stage, lt, sl.s.Ds); else drawScene(ctx, sl.plan, sl.assets, lt, sl.s.Ds);
  };

  function frame(ctx, t) {
    if (n === 1) { drawInto(ctx, 0, t, 0); return; }
    // أي مشهد نشط الآن؟ مشهد k يعمل في [start_k, start_k + Ds_k]؛ الانتقال في آخر نصف ثانية من k مع بداية k+1
    let k = 0; for (let i = n - 1; i >= 0; i--) if (t >= tl[i].start) { k = i; break; }
    const inTrans = k > 0 && t - tl[k].start < TRANSITION_S;
    for (let i = 0; i < n; i++) if (i < (inTrans ? k - 1 : k)) { if (!slots[i].done) release(i); }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!inTrans) { drawInto(ctx, k, t, 0); }
    else {
      const prev = k - 1, u = (t - tl[k].start) / TRANSITION_S, e = ease(u), dir = prev % 2 === 0 ? 1 : -1;
      drawInto(A.getContext("2d"), prev, t, 0); drawInto(B.getContext("2d"), k, t, 0);
      const m = M.getContext("2d"), blur = W * 0.06 * Math.sin(Math.PI * u), N = 17;
      m.setTransform(1, 0, 0, 1, 0, 0); m.globalCompositeOperation = "source-over"; m.fillStyle = "#000"; m.fillRect(0, 0, W, H);
      m.globalCompositeOperation = "lighter"; m.globalAlpha = 1 / N;
      for (let j = 0; j < N; j++) {
        const sub = (j / (N - 1) - 0.5) * blur;
        m.drawImage(A, -dir * e * W + sub, 0); m.drawImage(B, dir * (1 - e) * W + sub, 0);
      }
      m.globalAlpha = 1; m.globalCompositeOperation = "source-over";
      ctx.drawImage(M, 0, 0);
    }
    // دخول وخروج ناعمان للحملة كلها
    const fi = Math.min(1, t / 0.35), fo = Math.min(1, Math.max(0, (D - t) / 0.5)), a = 1 - Math.min(fi, fo);
    if (a > 0.001) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  }

  return {
    W, H, D, frame, timeline: tl,
    get gpu() { return gpu; }, get fallback2d() { return fallback2d; },
    get lost() { return slots.some((s) => s.stage?.lost); },
    dispose() { slots.forEach((_, i) => release(i)); },
  };
}

import { createCampaignRenderer, campaignTimeline, ROLES_BY_COUNT, ROLE_PLAN_INDEX } from "../scene/campaign.js";
import { checkCutout } from "./cutout-checks.js";
import { checkIdentity } from "./identity.js";
import { checkPlan } from "./plan-checks.js";
import { sourceStats, diffMasks, productDetail, contact, frameStats, textBoxMetrics, textIssues, FRAME_LIMITS } from "./frame-checks.js";
import { issue, CRITICAL, ADVISORY } from "./severity.js";
import { shotsFor, uiState } from "../scene/draw.js";

/*
 * بوابة الجودة قبل التصدير (المرحلة 1). تعمل في المتصفح على معاينة مصغّرة، ولا تلمس المصدّر ولا الخادم.
 *   runQualityGate({ plans, product, original?, copy, D, fonts, makeCanvas, expectedProductId?, scale?, onProgress? })
 * النتيجة: { pass, critical[], advisory[], notChecked[], stats, ms, frames }
 * pass=true تعني "لا عيوب حرجة مكتشفة" فقط — ليست شهادة بجودة التصميم.
 */
const toImageData = (canvas) => { const c = canvas.getContext("2d"); return c.getImageData(0, 0, canvas.width, canvas.height); };
const drawToData = (img, makeCanvas, maxSide = 960) => {
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height, k = Math.min(1, maxSide / Math.max(w0, h0));
  const c = makeCanvas(Math.max(1, Math.round(w0 * k)), Math.max(1, Math.round(h0 * k))), x = c.getContext("2d");
  x.clearRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); const id = toImageData(c); return { data: id.data, width: id.width, height: id.height, srcW: w0, srcH: h0 };
};
const dedupe = (list) => { const seen = new Map(); for (const it of list) { const k = it.code + "|" + it.where; const p = seen.get(k); if (!p || (it.severity === CRITICAL && p.severity !== CRITICAL)) seen.set(k, it); } return [...seen.values()]; };
const toURL = (id, makeCanvas) => { const c = makeCanvas(id.width, id.height); c.getContext("2d").putImageData(id, 0, 0); return c.toDataURL("image/jpeg", 0.8); };
const tick = () => new Promise((r) => setTimeout(r, 0));

export async function runQualityGate({ plans, product, original = null, copy = {}, D = 30, fonts, makeCanvas, expectedProductId = null, planProductId = null, scale = 0.4, onProgress = () => {}, framesPerScene = 3, keepImages = false }) {
  const t0 = performance.now(), issues = [], notChecked = [], stats = { scenes: [], plan: [] }, ms = {};
  const step = async (name, fn) => { const a = performance.now(); const r = await fn(); ms[name] = Math.round(performance.now() - a); return r; };

  // 1) الخطط (هندسة + أسعار + خصم)
  await step("plan", async () => { plans.forEach((p, i) => { const r = checkPlan(p, copy); r.issues.forEach((x) => issues.push({ ...x, where: `plan${i}:${x.where}` })); stats.plan.push(r.stats); }); });

  // 2) القص + الهوية
  const cutData = await step("cutout", async () => drawToData(product, makeCanvas));
  const cr = await step("cutout_checks", async () => checkCutout(cutData, { renderScale: 1 }));
  issues.push(...cr.issues); stats.cutout = cr.stats;
  let origData = null;
  if (original) { try { origData = drawToData(original, makeCanvas, 480); } catch { notChecked.push("original_unreadable"); } } else notChecked.push("original_missing");
  const ir = await step("identity", async () => checkIdentity({ planProductId: planProductId ?? plans[0]?.product?.id ?? plans[0]?.productId ?? null, expectedProductId, cutout: cutData, original: origData }));
  issues.push(...ir.issues); stats.identity = ir.stats;
  if (ir.stats.identity === "unchecked") notChecked.push("identity_vs_original");

  await tick(); onProgress(0.15);

  // 3) الإطارات: تمريرتان بنفس الأزمنة (مع المنتج ثم بمنتج شفاف) حتى نفصل المنتج عن المشهد
  const tl = campaignTimeline(D), n = tl.length, roles = ROLES_BY_COUNT[n] || [];
  const samples = [];
  tl.forEach((s, k) => {
    const dur = k < n - 1 ? s.step : s.Ds;
    for (let j = 0; j < framesPerScene; j++) samples.push({ t: +(s.start + dur * (0.3 + 0.5 * (j / Math.max(1, framesPerScene - 1)))).toFixed(3), k, kind: "steady" });
    shotsFor(s.Ds, roles[k] || null).filter((sh) => sh.glint).forEach((sh) => { for (let j = 0; j < 5; j++) samples.push({ t: +(s.start + sh.start + sh.len * (0.1 + 0.8 * j / 4)).toFixed(3), k, kind: "steady", glint: true }); });
    if (k > 0) samples.push({ t: +(s.start + 0.25).toFixed(3), k, kind: "transition" });
  });
  samples.sort((a, b) => a.t - b.t);
  const pw = product.naturalWidth || product.width, ph = product.naturalHeight || product.height;
  const blank = makeCanvas(pw, ph); // منتج شفاف بنفس الأبعاد: الهندسة والإضاءة تبقى كما هي
  const pass = async (prod, wanted, label, from, span) => {
    const rd = createCampaignRenderer({ plans, product: prod, fonts, makeCanvas, D, scale, samples: 4, stageScale: 0.7 });
    const cv = makeCanvas(rd.W, rd.H), ctx = cv.getContext("2d", { willReadFrequently: true }), out = [];
    try { for (let i = 0; i < wanted.length; i++) { rd.frame(ctx, wanted[i].t); out.push({ ...wanted[i], data: ctx.getImageData(0, 0, rd.W, rd.H) }); onProgress(from + span * ((i + 1) / wanted.length)); await tick(); } }
    finally { rd.dispose(); }
    return out;
  };
  const withF = await step("render_with", () => pass(product, samples, "with", 0.15, 0.4));
  const steady = samples.filter((s) => s.kind === "steady");
  const noF = await step("render_without", () => pass(blank, steady, "without", 0.55, 0.3));
  const noByT = new Map(noF.map((f) => [f.t, f.data]));

  const src = sourceStats(cutData), perScene = tl.map(() => ({ wash: 0, washGlint: 0, glintN: 0, floatN: 0, steady: 0, contactSig: [], detail: [], detached: 0, blank: 0, text: [], vis: {}, contactN: 0 }));
  const planFor = (k) => plans[roles[k] ? Math.min(ROLE_PLAN_INDEX[roles[k]], plans.length - 1) : 0];
  await step("analyse", async () => {
    for (const f of withF) {
      const ps = perScene[f.k], plan = planFor(f.k), W0 = plan.W, sc = f.data.width / W0;
      const fs = frameStats(f.data); f.stats = fs;
      if (f.kind === "steady") {
        ps.steady++;
        if (fs.std < 0.012 && (fs.mean < 0.03 || fs.mean > 0.97)) { ps.blank++; }
        const m = diffMasks(f.data, noByT.get(f.t));
        const det = productDetail(f.data, m, src); if (keepImages) (stats.frames ||= []).push({ t: f.t, k: f.k, glint: !!f.glint, det, img: toURL(f.data, makeCanvas) }); if (det) { ps.detail.push(det); if (f.glint) { ps.glintN++; if (det.wash) ps.washGlint++; } else if (det.wash) ps.wash++; }
        const c = contact(m);
        // لقطات التقريب/الحافة: القاعدة خارج الإطار عمداً، فلا يُحكم عليها بالتعليق
        const edge = m.bbox && (m.bbox.y1 >= m.h - 2 || m.bbox.x0 <= 1 || m.bbox.x1 >= m.w - 2);
        if (c && !edge) { ps.contactN++; ps.contactSig.push(c.signal); if (c.signal < FRAME_LIMITS.contactSignal) ps.floatN++; if (c.shadowOffset > 0.35) ps.detached++; }
        // النصوص: فقط ما هو ظاهر فعلاً في هذه اللحظة من اللقطات (تقدم الظهور 100% ورؤية ≥ 95%)
        const sl = tl[f.k], shots = shotsFor(sl.Ds, roles[f.k] || null), ui = uiState(shots, Math.min(f.t - sl.start, sl.Ds));
        const grp = (key) => (/^feature/.test(key) ? ui.feats : /^(price|cta|discount)$/.test(key) ? ui.buy : ui.head);
        const T = plan.text || {};
        const boxes = [["title", T.title], ["price", T.price], ["cta", T.cta], ["sub", T.sub], ...(T.features || []).map((x, i) => ["feature" + i, x])];
        for (const [key, o] of boxes) if (o?.box) {
          const g = grp(key); if (!(g.p >= 0.99 && g.v >= 0.95)) continue;
          const mt = textBoxMetrics(f.data, o.box, sc); if (!mt) continue;
          ps.vis[key] = (ps.vis[key] || 0) + 1;
          ps.text.push(...textIssues(mt, `s${f.k}:${key}`, o.size || 0, W0, /^(title|sub)$/.test(key)).map((x) => ({ ...x, t: f.t, key })));
        }
      }
    }
    // الانتقالات: سطوع الإطار الانتقالي مقارنةً بأقرب إطارين ثابتين
    for (const f of withF.filter((x) => x.kind === "transition")) {
      const around = withF.filter((x) => x.kind === "steady" && (x.k === f.k || x.k === f.k - 1)).map((x) => x.stats.mean);
      const lo = Math.min(...around);
      if (f.stats.mean < 0.35 * lo && lo > 0.08) issues.push({ ...issue("transition_glitch", CRITICAL, `s${f.k - 1}→s${f.k}`, +f.stats.mean.toFixed(3)), t: f.t });
    }
  });

  tl.forEach((s, k) => {
    const ps = perScene[k], need = FRAME_LIMITS.minFramesToFlag, w = `scene${k}`;
    if (ps.wash >= need) issues.push(issue("glow_washout", CRITICAL, w, `${ps.wash}/${ps.steady}`));
    else if (ps.wash === 1) issues.push(issue("glow_washout", ADVISORY, w, `1/${ps.steady}`));
    // لمعة العرض (حركة مقصودة): إن بيّضت المنتج في ≥ 60% من لقطاتها فهي ملاحظة جمالية، لا عيب حرج
    if (ps.glintN && ps.washGlint / ps.glintN >= 0.6) issues.push(issue("glint_wash", ADVISORY, w, `${ps.washGlint}/${ps.glintN}`));
    if (ps.blank >= 1) issues.push(issue("frame_blank", CRITICAL, w, ps.blank));
    if (ps.contactN >= 2 && ps.floatN / ps.contactN >= 0.67) issues.push(issue("floating", ADVISORY, w, `${ps.floatN}/${ps.contactN}`));
    if (ps.contactN >= 2 && ps.detached / ps.contactN >= 0.67) issues.push(issue("shadow_detached", ADVISORY, w));
    // نصوص: نحتفظ بالحالة الأسوأ لكل صندوق، ونشترط تكرارها في إطارين على الأقل لتفادي لحظات الظهور المتحرك
    const byKey = new Map(); for (const it of ps.text) { const k2 = it.code + "|" + it.where; (byKey.get(k2) || byKey.set(k2, []).get(k2)).push(it); }
    for (const arr of byKey.values()) { const need2 = Math.min(need, ps.vis[arr[0].key] || 1), crit = arr.filter((x) => x.severity === CRITICAL).length; if (crit >= need2) issues.push(arr.find((x) => x.severity === CRITICAL)); else if (arr.length >= need2 || crit) issues.push({ ...arr[0], severity: ADVISORY }); }
    stats.scenes.push({ scene: k, steadyFrames: ps.steady, washFrames: ps.wash, glintFrames: ps.glintN, glintWash: ps.washGlint, floatFrames: ps.floatN, contactMed: ps.contactSig.length ? +[...ps.contactSig].sort((a, b) => a - b)[ps.contactSig.length >> 1].toFixed(4) : null, detail: ps.detail[0] || null });
  });

  const all = dedupe(issues);
  const critical = all.filter((x) => x.severity === CRITICAL), advisory = all.filter((x) => x.severity !== CRITICAL);
  onProgress(1);
  return { pass: critical.length === 0, critical, advisory, notChecked, stats, ms: { ...ms, total: Math.round(performance.now() - t0) }, frames: { sampled: withF.length, analysed: steady.length * 2 + withF.length - steady.length }, version: "qa-2", limits: ["identity_colour_only"] };
}

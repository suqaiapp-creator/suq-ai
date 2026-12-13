import { distanceTo, components, lum, downscale } from "./pixels.js";
import { issue, CRITICAL, ADVISORY } from "./severity.js";

/*
 * فحص قناع القص (RGBA بقناة ألفا) — يعمل على نسخة مصغّرة (≤ 480) للسرعة.
 * الحدود هنا معايرة على الصور الحقيقية والمصطنعة في docs/zahla-pro-engine؛ كل قيمة اسمها واضح لتُعدَّل.
 */
export const CUTOUT_LIMITS = {
  holeIrregularMin: 0.012,     // مساحة الثقب غير المنتظم ÷ مساحة المنتج لإنذار تنبيهي
  holeIrregularCritical: 0.03,
  holeCompactness: 1.9,        // محيط²/(4π·مساحة) أكبر منه = ثقب متعرّج (الثقوب الطبيعية كالمقابض دائرية/ملساء)
  haloWhiteFrac: 0.30, haloWhiteCritical: 0.55,
  translucentWarn: 0.012, translucentCritical: 0.04,
  fragmentWarn: 0.015,
  bgResidueWarn: 0.30, bgResidueCritical: 0.45,  // معايرة: أقصى قيمة على قصّات نظيفة حقيقية 0.17–0.20
  minSidePx: 360,
};

const solid = (a) => a >= 200, clear = (a) => a < 24;

export function checkCutout(cut, { renderScale = 1 } = {}) {
  const out = [], stats = {};
  const img = downscale(cut, 480), { width: w, height: h, data: d } = img, n = w * h;
  const A = (i) => d[i * 4 + 3];
  let opaque = 0; for (let i = 0; i < n; i++) if (solid(A(i))) opaque++;
  stats.opaquePct = +(opaque / n).toFixed(3);
  if (opaque < 50) return { issues: [issue("cutout_holes", CRITICAL, "cutout", "empty")], stats };

  // خارج/داخل: التعبئة من الحدود على الشفاف تعطي الخارج؛ الشفاف المغلق = ثقوب
  const trans = new Uint8Array(n); for (let i = 0; i < n; i++) trans[i] = clear(A(i)) ? 1 : 0;
  const ext = new Uint8Array(n), st = [];
  const seed = (i) => { if (trans[i] && !ext[i]) { ext[i] = 1; st.push(i); } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (st.length) { const i = st.pop(), x = i % w, y = (i / w) | 0; if (x > 0) seed(i - 1); if (x < w - 1) seed(i + 1); if (y > 0) seed(i - w); if (y < h - 1) seed(i + w); }
  const holes = new Uint8Array(n); for (let i = 0; i < n; i++) holes[i] = trans[i] && !ext[i] ? 1 : 0;
  const hc = components(holes, w, h);
  let irregular = 0, holeTotal = 0;
  for (let id = 1; id < hc.comps.length; id++) {
    const c = hc.comps[id]; if (c.area < 6) continue;
    let per = 0;
    for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) {
      const i = y * w + x; if (hc.label[i] !== id) continue;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || hc.label[i - 1] !== id || hc.label[i + 1] !== id || hc.label[i - w] !== id || hc.label[i + w] !== id) per++;
    }
    const compact = (per * per) / (4 * Math.PI * c.area);
    holeTotal += c.area;
    if (compact > CUTOUT_LIMITS.holeCompactness) irregular += c.area;
  }
  stats.holesPct = +(holeTotal / opaque).toFixed(4); stats.holesIrregularPct = +(irregular / opaque).toFixed(4);
  if (irregular / opaque >= CUTOUT_LIMITS.holeIrregularMin) out.push(issue("cutout_holes", irregular / opaque >= CUTOUT_LIMITS.holeIrregularCritical ? CRITICAL : ADVISORY, "cutout", stats.holesIrregularPct));

  // مسافة كل بكسل إلى الشفاف: للهالة وللأجزاء نصف الشفافة الداخلية
  const dist = distanceTo(img, (i) => clear(A(i)));
  let ringN = 0, ringL = 0, innerN = 0, innerL = 0, ringWhite = 0, translucent = 0;
  for (let i = 0; i < n; i++) {
    const a = A(i); if (a < 24) continue;
    const l = lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), dd = dist[i];
    if (a >= 24 && a < 232 && dd >= 4) translucent++;
    if (solid(a) && dd <= 2.5) { ringN++; ringL += l; }
    else if (solid(a) && dd >= 5 && dd <= 10) { innerN++; innerL += l; }
  }
  stats.translucentPct = +(translucent / opaque).toFixed(4);
  if (translucent / opaque >= CUTOUT_LIMITS.translucentWarn) out.push(issue("cutout_translucent", translucent / opaque >= CUTOUT_LIMITS.translucentCritical ? CRITICAL : ADVISORY, "cutout", stats.translucentPct));
  if (ringN > 40 && innerN > 40) {
    const innerMean = innerL / innerN;
    for (let i = 0; i < n; i++) {
      const a = A(i); if (!solid(a) || dist[i] > 2.5) continue;
      const l = lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      if (l > 0.82 && l - innerMean > 0.25) ringWhite++;
    }
    stats.ringMeanDelta = +(ringL / ringN - innerMean).toFixed(3); stats.haloWhitePct = +(ringWhite / ringN).toFixed(3);
    if (ringWhite / ringN >= CUTOUT_LIMITS.haloWhiteFrac && innerMean < 0.7) out.push(issue("cutout_halo", ringWhite / ringN >= CUTOUT_LIMITS.haloWhiteCritical ? CRITICAL : ADVISORY, "cutout", stats.haloWhitePct));
  }

  // قطع صغيرة منفصلة
  const solidMask = new Uint8Array(n); for (let i = 0; i < n; i++) solidMask[i] = A(i) >= 128 ? 1 : 0;
  const sc = components(solidMask, w, h), areas = sc.comps.slice(1).map((c) => c.area).sort((a, b) => b - a);
  if (areas.length > 1) {
    const small = areas.slice(1).filter((a) => a >= 12 && a / areas[0] < 0.25 && a / areas[0] >= 0.004).reduce((s, a) => s + a, 0);
    stats.fragmentsPct = +(small / areas[0]).toFixed(4);
    if (small / areas[0] >= CUTOUT_LIMITS.fragmentWarn) out.push(issue("cutout_fragments", ADVISORY, "cutout", stats.fragmentsPct));
  }

  // الدقة: عرض/ارتفاع القص الأصلي مقابل حجمه على الشاشة
  const side = Math.min(cut.width, cut.height);
  stats.sidePx = side;
  if (side < CUTOUT_LIMITS.minSidePx * renderScale) out.push(issue("cutout_low_res", ADVISORY, "cutout", side));
  return { issues: out, stats };
}

import { lum, relLum, contrastRatio, percentile } from "./pixels.js";
import { issue, CRITICAL, ADVISORY } from "./severity.js";

/*
 * فحوص الإطارات المرسومة. الفكرة: كل إطار يُرسم مرتين بنفس الزمن والبذرة — مرة مع المنتج ومرة بمنتج شفاف —
 * فالفرق بينهما يعطي قناع المنتج وظلّه وانعكاسه بدقة، دون الاعتماد على تخمين مواضعه من الخطة.
 */
export const FRAME_LIMITS = {
  maskThreshold: 28,         // مجموع فروق القنوات لاعتبار البكسل منتجاً/ظلاً
  washStdRatio: 0.55,        // تباين الإطار ÷ تباين المنتج الأصلي أقل من هذا = تفاصيل ضائعة
  strokeGrad: 0.22, glyphEdgeMin: 0.012,   // تدرّج سطوع موضعي يعتبر حافة حرف
  washMeanRise: 0.12, washMeanRiseHard: 0.18,        // ارتفاع متوسط السطوع عن الأصل
  washClipRise: 0.18, washBrightRise: 0.30,  // نسبة بكسلات المنتج الأفتح من 0.85 مقارنةً بالأصل        // ارتفاع نسبة البكسلات المحروقة (>0.97) عن الأصل
  contactSignal: 0.012,      // متوسط |فرق السطوع| تحت القاعدة؛ أقل منه = لا ظل ولا انعكاس
  contrastCritical: 1.8, contrastAdvisory: 3.0,
  minFramesToFlag: 2,
};

export const sourceStats = (cut) => {
  const { data, width, height } = cut; let n = 0, s = 0, s2 = 0, clip = 0, br = 0;
  for (let i = 0; i < width * height; i++) { if (data[i * 4 + 3] < 200) continue; const l = lum(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]); n++; s += l; s2 += l * l; if (l > 0.97) clip++; if (l > 0.85) br++; }
  if (!n) return { n: 0, mean: 0, std: 0, clip: 0, bright: 0 };
  const m = s / n; return { n, mean: m, std: Math.sqrt(Math.max(0, s2 / n - m * m)), clip: clip / n, bright: br / n };
};

/** قناع المنتج (جسم) وقناع الظل/الانعكاس الضعيف من إطارين متطابقي الأبعاد */
export function diffMasks(withF, noF) {
  const { width: w, height: h } = withF, n = w * h, body = new Uint8Array(n), soft = new Uint8Array(n), dl = new Float32Array(n);
  const a = withF.data, b = noF.data, T = FRAME_LIMITS.maskThreshold;
  let bx0 = w, bx1 = 0, by0 = h, by1 = 0, area = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4, dr = a[o] - b[o], dg = a[o + 1] - b[o + 1], db = a[o + 2] - b[o + 2], d = Math.abs(dr) + Math.abs(dg) + Math.abs(db);
    dl[i] = lum(a[o], a[o + 1], a[o + 2]) - lum(b[o], b[o + 1], b[o + 2]);
    if (d <= T) continue;
    // ظل: كل القنوات أغمق بنسبة متقاربة
    let shadow = false;
    if (dr <= 0 && dg <= 0 && db <= 0 && b[o] > 20 && b[o + 1] > 20 && b[o + 2] > 20) {
      const r1 = a[o] / b[o], r2 = a[o + 1] / b[o + 1], r3 = a[o + 2] / b[o + 2], m = (r1 + r2 + r3) / 3;
      shadow = m < 0.97 && m > 0.3 && Math.max(Math.abs(r1 - m), Math.abs(r2 - m), Math.abs(r3 - m)) < 0.12;
    }
    if (shadow || d < T * 2.2) soft[i] = 1; else {
      body[i] = 1; area++; const x = i % w, y = (i / w) | 0;
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
    }
  }
  return { body, soft, dl, area, bbox: area ? { x0: bx0, y0: by0, x1: bx1, y1: by1 } : null, w, h };
}

/** تفاصيل المنتج داخل قناعه في الإطار مقارنةً بالأصل */
export function productDetail(withF, m, src) {
  const { data } = withF; let n = 0, s = 0, s2 = 0, clip = 0, br = 0;
  for (let i = 0; i < m.w * m.h; i++) { if (!m.body[i]) continue; const l = lum(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]); n++; s += l; s2 += l * l; if (l > 0.97) clip++; if (l > 0.85) br++; }
  if (n < 60) return null;
  const mean = s / n, std = Math.sqrt(Math.max(0, s2 / n - mean * mean)), L = FRAME_LIMITS;
  const wash = (src.std > 0.03 && std < src.std * L.washStdRatio && mean - src.mean > L.washMeanRise) || (clip / n - src.clip > L.washClipRise) || (br / n - src.bright > L.washBrightRise) || (mean - src.mean > L.washMeanRiseHard) || (br / n - src.bright > 0.10 && mean - src.mean > 0.08);
  return { mean: +mean.toFixed(3), std: +std.toFixed(3), clip: +(clip / n).toFixed(3), bright: +(br / n).toFixed(3), wash };
}

/** هل يلامس المنتج السطح (ظل/انعكاس تحت القاعدة)؟ */
export function contact(m) {
  if (!m.bbox) return null;
  const { x0, x1, y0, y1 } = m.bbox, bh = y1 - y0 + 1, band = Math.max(3, Math.round(bh * 0.12));
  let s = 0, c = 0;
  for (let y = y1 - 1; y < Math.min(m.h, y1 + band); y++) for (let x = x0; x <= x1; x++) { s += Math.abs(m.dl[y * m.w + x]); c++; }
  const signal = c ? s / c : 0;
  // ظل منفصل: مركز كتلة الظل الأسفل بعيد أفقياً عن مركز المنتج
  let sx = 0, sw = 0; const cx = (x0 + x1) / 2;
  for (let y = y1; y < Math.min(m.h, y1 + bh * 0.5); y++) for (let x = 0; x < m.w; x++) { const v = m.dl[y * m.w + x]; if (v < -0.04) { sx += x * -v; sw += -v; } }
  const off = sw > 5 ? Math.abs(sx / sw - cx) / Math.max(1, x1 - x0) : 0;
  return { signal: +signal.toFixed(4), shadowOffset: +off.toFixed(2), cx: (x0 + x1) / 2 / m.w, bottom: y1 / m.h };
}

/** إطار شبه فارغ */
export const frameStats = (f) => {
  const { data, width, height } = f; let s = 0, s2 = 0; const n = width * height;
  for (let i = 0; i < n; i++) { const l = lum(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]); s += l; s2 += l * l; }
  const mean = s / n; return { mean, std: Math.sqrt(Math.max(0, s2 / n - mean * mean)) };
};

/** تباين النص مقابل خلفية صندوقه (نسب مئوية 3%/97% للسطوع النسبي) + تجاوز الحبر خارج الصندوق */
export function textBoxMetrics(frame, box, scale) {
  const { width: w, height: h, data } = frame;
  const x0 = Math.max(0, Math.floor(box.left * scale)), y0 = Math.max(0, Math.floor(box.top * scale));
  const x1 = Math.min(w, Math.ceil((box.left + box.width) * scale)), y1 = Math.min(h, Math.ceil((box.top + box.height) * scale));
  if (x1 - x0 < 4 || y1 - y0 < 4) return null;
  const vals = [], ls = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * w + x) * 4; vals.push(relLum(data[o], data[o + 1], data[o + 2])); ls.push(lum(data[o], data[o + 1], data[o + 2])); }
  const lo = percentile(vals, 0.008), hi = percentile(vals, 0.992), mid = percentile(vals, 0.5), med = percentile(ls, 0.5);
  // تجاوز الحبر: "حبر" = حواف حادة (تدرّج سطوع موضعي عالٍ، سمة ضربات الخط) وليس مجرد فرق سطوع؛ فتوهج الخلفية الناعم يعبر حافة الصندوق دون أن يُحتسب نصاً مقصوصاً
  const g = (x, y) => { if (x < 1 || x >= w - 1 || y < 1 || y >= h - 1) return 0; const o = (y * w + x) * 4, l0 = lum(data[o], data[o + 1], data[o + 2]); return Math.abs(lum(data[o + 4], data[o + 5], data[o + 6]) - l0) + Math.abs(lum(data[o + w * 4], data[o + w * 4 + 1], data[o + w * 4 + 2]) - l0) > FRAME_LIMITS.strokeGrad ? 1 : 0; };
  let edges = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) edges += g(x, y);
  const band = Math.max(2, Math.round((x1 - x0) * 0.015)); let inside = 0, outside = 0;
  for (let y = y0; y < y1; y++) for (let k = 0; k < band; k++) { inside += g(x0 + k, y) + g(x1 - 1 - k, y); outside += g(x0 - 1 - k, y) + g(x1 + k, y); }
  return { edgeDensity: +(edges / ((x1 - x0) * (y1 - y0))).toFixed(4), contrast: +Math.max(contrastRatio(hi, mid), contrastRatio(lo, mid)).toFixed(2), spill: inside > 6 ? +(outside / inside).toFixed(2) : 0, inkAtEdge: +(inside / (2 * band * (y1 - y0))).toFixed(3) };
}

export function textIssues(metrics, key, size, W, checkClip = true) {
  const out = [], L = FRAME_LIMITS;
  if (!metrics) return out;
  const large = size >= W * 0.05;
  // التباين المقاس تقدير (نسب مئوية داخل الصندوق). حرج فقط إذا لم تظهر حواف حروف حادة؛ ظهور الحواف يعني أن الحروف مقروءة جزئياً فيبقى تنبيهاً
  const noGlyphEdges = (metrics.edgeDensity ?? 0) < L.glyphEdgeMin;
  if (metrics.contrast < L.contrastCritical && noGlyphEdges) out.push(issue("text_contrast", CRITICAL, key, metrics.contrast));
  else if (metrics.contrast < L.contrastCritical) out.push(issue("text_contrast", ADVISORY, key, metrics.contrast));
  else if (metrics.contrast < (large ? 2.4 : L.contrastAdvisory)) out.push(issue("text_contrast", ADVISORY, key, metrics.contrast));
  if (checkClip && metrics.spill > 0.4 && metrics.inkAtEdge > 0.06) out.push(issue("text_clipped", CRITICAL, key, metrics.spill));
  return out;
}

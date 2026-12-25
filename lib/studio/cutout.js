import "server-only";
import sharp from "sharp";
import { loadBackgroundRemovalModel } from "../templates/background-removal-loader";
import { segmentPrecise } from "./cutout-precise";

/*
 * إزالة خلفية المنتج مجاناً وبدون أي API خارجي.
 * 1) نموذج u2netp المحلي (مضمّن في المشروع، يعمل على CPU) — يتعامل مع الخلفيات
 *    المعقدة والمنتجات البيضاء/الداكنة والصور الحقيقية.
 * 2) إن تعذّر تشغيل النموذج: تعبئة من الحواف (flood fill) للخلفيات المتجانسة.
 * 3) إن فشل الاثنان: نرجع الصورة الأصلية (processed=false) لتُعرض في إطار أنيق.
 */
const WORK = 1200;


const MODEL_SIZE = 320;
const ML_TIMEOUT_MS = 20000;
let sessionPromise = null;

async function getSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort = await import("onnxruntime-node");
      const model = await loadBackgroundRemovalModel();
      const session = await ort.InferenceSession.create(new Uint8Array(model.buffer), {
        executionProviders: ["cpu"], graphOptimizationLevel: "all", intraOpNumThreads: 1, interOpNumThreads: 1,
      });
      return { ort, session };
    })().catch((e) => { sessionPromise = null; throw e; });
  }
  return sessionPromise;
}

/** يشغّل u2netp ويرجع خريطة 320×320 بقيم 0..255 */
export async function segmentWithLocalModel(rgba, w, h) {
  const { ort, session } = await getSession();
  const rgb = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
    .removeAlpha().resize(MODEL_SIZE, MODEL_SIZE, { fit: "fill" }).raw().toBuffer();
  const px = MODEL_SIZE * MODEL_SIZE;
  let max = 1;
  for (let i = 0; i < rgb.length; i++) if (rgb[i] > max) max = rgb[i];
  const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
  const t = new Float32Array(px * 3);
  for (let i = 0; i < px; i++) for (let c = 0; c < 3; c++) t[c * px + i] = (rgb[i * 3 + c] / max - mean[c]) / std[c];
  const input = new ort.Tensor("float32", t, [1, 3, MODEL_SIZE, MODEL_SIZE]);
  const run = session.run({ [session.inputNames[0]]: input });
  let timer;
  const outputs = await Promise.race([
    run,
    new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("ml_timeout")), ML_TIMEOUT_MS); }),
  ]).finally(() => clearTimeout(timer));
  const out = outputs[session.outputNames[0]];
  if (!out || out.data.length !== px) throw new Error("bad_model_output");
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < px; i++) { const v = out.data[i]; if (!Number.isFinite(v)) throw new Error("bad_model_value"); if (v < lo) lo = v; if (v > hi) hi = v; }
  if (hi - lo < 1e-6) throw new Error("empty_mask");
  const mask = Buffer.alloc(px);
  for (let i = 0; i < px; i++) mask[i] = Math.round(((out.data[i] - lo) / (hi - lo)) * 255);
  return mask;
}

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** يحوّل خريطة النموذج إلى ألفا نظيفة: حواف حادة، حذف الجزر الصغيرة، سدّ الثقوب الصغيرة */
async function buildAlphaFromMask(mask320, w, h, rgba = null, size = MODEL_SIZE) {
  const n = w * h;
  const up = await sharp(mask320, { raw: { width: size, height: size, channels: 1 } })
    .resize(w, h, { fit: "fill", kernel: "cubic" }).toColourspace("b-w").raw().toBuffer();
  if (up.length !== n) return null;
  const alpha = new Uint8Array(n);
  const bin = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const v = up[i] / 255;
    alpha[i] = Math.round(smooth(0.38, 0.62, v) * 255);
    bin[i] = v >= 0.5 ? 1 : 0;
  }
  // مكوّنات متصلة: نبقي الكبيرة فقط
  const label = new Int32Array(n);
  const stack = new Int32Array(n);
  const sizes = [0];
  let nl = 0;
  for (let s = 0; s < n; s++) {
    if (!bin[s] || label[s]) continue;
    nl++; let sp = 0, size = 0;
    stack[sp++] = s; label[s] = nl;
    while (sp) {
      const p = stack[--sp]; size++;
      const x = p % w;
      if (x > 0 && bin[p - 1] && !label[p - 1]) { label[p - 1] = nl; stack[sp++] = p - 1; }
      if (x < w - 1 && bin[p + 1] && !label[p + 1]) { label[p + 1] = nl; stack[sp++] = p + 1; }
      if (p >= w && bin[p - w] && !label[p - w]) { label[p - w] = nl; stack[sp++] = p - w; }
      if (p < n - w && bin[p + w] && !label[p + w]) { label[p + w] = nl; stack[sp++] = p + w; }
    }
    sizes.push(size);
  }
  const biggest = Math.max(0, ...sizes);
  if (!biggest) return null;
  const keep = sizes.map((sz) => sz >= biggest * 0.12);
  const keepMask = Buffer.alloc(n);
  for (let i = 0; i < n; i++) if (label[i] && keep[label[i]]) keepMask[i] = 255;
  const gate = await sharp(keepMask, { raw: { width: w, height: h, channels: 1 } }).blur(6).toColourspace("b-w").raw().toBuffer();
  for (let i = 0; i < n; i++) if (gate[i] < 8) alpha[i] = 0;
  // ثقوب صغيرة داخل المنتج (غير متصلة بالحافة) نملؤها؛ الكبيرة (مقبض الكوب) تبقى شفافة
  const seen = new Uint8Array(n);
  const starts = [];
  for (let x = 0; x < w; x++) { starts.push(x, (h - 1) * w + x); }
  for (let y = 0; y < h; y++) { starts.push(y * w, y * w + w - 1); }
  const isBg = (p) => alpha[p] < 128;
  let sp = 0;
  for (const s of starts) if (!seen[s] && isBg(s)) { seen[s] = 1; stack[sp++] = s; }
  while (sp) {
    const p = stack[--sp]; const x = p % w;
    if (x > 0 && !seen[p - 1] && isBg(p - 1)) { seen[p - 1] = 1; stack[sp++] = p - 1; }
    if (x < w - 1 && !seen[p + 1] && isBg(p + 1)) { seen[p + 1] = 1; stack[sp++] = p + 1; }
    if (p >= w && !seen[p - w] && isBg(p - w)) { seen[p - w] = 1; stack[sp++] = p - w; }
    if (p < n - w && !seen[p + w] && isBg(p + w)) { seen[p + w] = 1; stack[sp++] = p + w; }
  }
  const holeLimit = Math.max(200, biggest * 0.004);
  const hseen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (seen[s] || hseen[s] || !isBg(s)) continue;
    const members = [];
    sp = 0; stack[sp++] = s; hseen[s] = 1;
    while (sp) {
      const p = stack[--sp]; members.push(p); const x = p % w;
      if (x > 0 && !seen[p - 1] && !hseen[p - 1] && isBg(p - 1)) { hseen[p - 1] = 1; stack[sp++] = p - 1; }
      if (x < w - 1 && !seen[p + 1] && !hseen[p + 1] && isBg(p + 1)) { hseen[p + 1] = 1; stack[sp++] = p + 1; }
      if (p >= w && !seen[p - w] && !hseen[p - w] && isBg(p - w)) { hseen[p - w] = 1; stack[sp++] = p - w; }
      if (p < n - w && !seen[p + w] && !hseen[p + w] && isBg(p + w)) { hseen[p + w] = 1; stack[sp++] = p + w; }
    }
    if (members.length < holeLimit) for (const p of members) alpha[p] = 255;
  }
  if (rgba) recoverEdges(rgba, up, alpha, w, h);
  alpha.completed = completeFlatCuts(alpha, w, h);
  let mid = 0, fgPx = 0;
  for (let i = 0; i < n; i++) { if (up[i] >= 64 && up[i] <= 192) mid++; if (alpha[i] > 128) fgPx++; }
  alpha.uncertain = fgPx ? mid / fgPx : 1; // نسبة الحواف غير المؤكدة (دليل جودة القص)
  return alpha;
}

/*
 * استعادة الحواف المفقودة (عام لكل المنتجات): النموذج أحياناً يعطي احتمالاً متوسطاً
 * لأجزاء حقيقية من المنتج (حافة كوب، غطاء زجاجة، طرف قماش). نعيد أي بكسل قريب من المنتج
 * وباحتمال غير معدوم إذا كان لونه أقرب إلى لون المنتج المحلي منه إلى لون الخلفية المحلي.
 * لا يرسم شيئاً جديداً: فقط يستعيد بكسلات موجودة فعلاً في الصورة الأصلية.
 */
function recoverEdges(d, prob, alpha, w, h) {
  const n = w * h;
  const R = Math.max(6, Math.round(Math.max(w, h) * 0.018));
  const W1 = w + 1;
  const total0 = (() => { let s = 0; for (let i = 0; i < n; i++) if (alpha[i] >= 128) s++; return s; })();
  let added = 0;
  const cap = n * 0.08; // حماية: لا نضيف أكثر من 8% من الصورة
  for (let pass = 0; pass < 1; pass++) {
    const mk = () => new Float32Array((w + 1) * (h + 1));
    const fR = mk(), fG = mk(), fB = mk(), fN = mk(), bR = mk(), bG = mk(), bB = mk(), bN = mk();
    for (let y = 0; y < h; y++) {
      let a0 = 0, a1 = 0, a2 = 0, a3 = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0;
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const isF = alpha[p] >= 230, isB = alpha[p] <= 20 && prob[p] < 26;
        if (isF) { a0 += d[p * 4]; a1 += d[p * 4 + 1]; a2 += d[p * 4 + 2]; a3++; }
        if (isB) { b0 += d[p * 4]; b1 += d[p * 4 + 1]; b2 += d[p * 4 + 2]; b3++; }
        const i = (y + 1) * W1 + x + 1, up = y * W1 + x + 1;
        fR[i] = fR[up] + a0; fG[i] = fG[up] + a1; fB[i] = fB[up] + a2; fN[i] = fN[up] + a3;
        bR[i] = bR[up] + b0; bG[i] = bG[up] + b1; bB[i] = bB[up] + b2; bN[i] = bN[up] + b3;
      }
    }
    const win = (I, x0, y0, x1, y1) => I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0];
    const add = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (alpha[p] >= 200) continue;
        const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
        const nf = win(fN, x0, y0, x1, y1);
        if (nf < 12) continue; // لا منتج مؤكد قريب
        // مرجع الخلفية: نافذة أوسع قليلاً (نقاط الخلفية قد تكون بعيدة عن الفجوة)
        const bx0 = x0, bx1 = x1, by0 = y0, by1 = y1;
        const nb = win(bN, bx0, by0, bx1, by1);
        if (nb < 12) continue;
        const q = p * 4;
        const dF = (() => { const a = d[q] - win(fR, x0, y0, x1, y1) / nf, b = d[q + 1] - win(fG, x0, y0, x1, y1) / nf, c2 = d[q + 2] - win(fB, x0, y0, x1, y1) / nf; return Math.sqrt(a * a + b * b + c2 * c2); })();
        const dB = (() => { const a = d[q] - win(bR, bx0, by0, bx1, by1) / nb, b = d[q + 1] - win(bG, bx0, by0, bx1, by1) / nb, c2 = d[q + 2] - win(bB, bx0, by0, bx1, by1) / nb; return Math.sqrt(a * a + b * b + c2 * c2); })();
        // (أ) احتمال معتبر من النموذج + لون أقرب للمنتج،  (ب) دليل لوني قوي جداً (قضمة مستطيلة في الحافة)
        if (prob[p] >= 56 && dF < dB * 0.55 && dF < 60) add.push(p);
      }
    }
    if (!add.length || added + add.length > cap) break;
    for (const p of add) alpha[p] = 235;
    added += add.length;
  }
  if (added > cap || total0 === 0) return;
  // إغلاق صغير: بكسل شفاف محاط بمنتج من جهتين متقابلتين يصبح منتجاً
  const fill = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x;
    if (alpha[p] >= 128) continue;
    const L = alpha[p - 1] >= 200, Rr = alpha[p + 1] >= 200, U = alpha[p - w] >= 200, D = alpha[p + w] >= 200;
    if ((L && Rr) || (U && D)) fill.push(p);
  }
  for (const p of fill) alpha[p] = 235;
}


/*
 * استكمال الحواف المقطوعة (حافة كوب/علبة/غطاء ضاعت بسبب تشابه لونها مع الخلفية).
 * القاعدة الهندسية العامة: الجزء العلوي (أو السفلي) من جسم مقصوص يجب أن يكون محدّباً تقريباً. فإن وُجد «انخساف»
 * عريض وضحل في الحافة بين نقطتين أعلى منه (نسبة العمق/العرض صغيرة)، فهو غالباً حافة مفقودة لا شكل حقيقي، فنملؤه
 * بالبكسلات الأصلية الموجودة في الصورة (لا نرسم شيئاً). الانخسافات الضيقة أو العميقة (مقبض، عنق زجاجة، فتحة) لا تُلمس.
 * يرجع عدد البكسلات المضافة.
 */
export function completeFlatCuts(alpha, w, h) {
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 - x0 < 20 || y1 - y0 < 20) return 0;
  const objW = x1 - x0 + 1, objH = y1 - y0 + 1;
  let added = 0;
  for (const dir of [1, -1]) { // 1: الحافة العليا، -1: السفلى
    const prof = new Array(w).fill(null);
    for (let x = x0; x <= x1; x++) {
      if (dir === 1) { for (let y = y0; y <= y1; y++) if (alpha[y * w + x] > 128) { prof[x] = y; break; } }
      else { for (let y = y1; y >= y0; y--) if (alpha[y * w + x] > 128) { prof[x] = y; break; } }
    }
    // غلاف محدّب علوي لنقاط (x, y) حيث الأعلى = الأقل y (أو الأكبر y للسفلى)
    const sgn = dir === 1 ? 1 : -1;
    const pts = [];
    for (let x = x0; x <= x1; x++) if (prof[x] != null) pts.push([x, sgn * prof[x]]);
    const hull = [];
    for (const pt of pts) {
      while (hull.length >= 2) {
        const [ax, ay] = hull[hull.length - 2], [bx, by] = hull[hull.length - 1];
        // نبقي الغلاف الذي يحافظ على أصغر y (الأعلى): نزيل b إن كان فوق الخط a-pt (أي y أكبر)
        const cross = (bx - ax) * (pt[1] - ay) - (by - ay) * (pt[0] - ax);
        if (cross <= 0) hull.pop(); else break;
      }
      hull.push(pt);
    }
    const env = new Array(w).fill(null);
    for (let i = 0; i + 1 < hull.length; i++) {
      const [ax, ay] = hull[i], [bx, by] = hull[i + 1];
      for (let x = ax; x <= bx; x++) env[x] = ay + ((by - ay) * (x - ax)) / Math.max(1, bx - ax);
    }
    let x = x0;
    while (x <= x1) {
      if (prof[x] == null || env[x] == null || sgn * prof[x] - env[x] < 1.5) { x++; continue; }
      let s = x, maxD = 0;
      while (x <= x1 && prof[x] != null && env[x] != null && sgn * prof[x] - env[x] >= 1.5) { maxD = Math.max(maxD, sgn * prof[x] - env[x]); x++; }
      const runW = x - s;
      if (runW >= objW * 0.25 && maxD <= objH * 0.07 && maxD / runW <= 0.12) {
        for (let xx = s; xx < x; xx++) {
          const yEdge = Math.round(sgn * env[xx]);
          const from = dir === 1 ? yEdge : prof[xx] + 1, to = dir === 1 ? prof[xx] - 1 : yEdge;
          for (let yy = Math.max(0, from); yy <= Math.min(h - 1, to); yy++) { const p = yy * w + xx; if (alpha[p] < 230) { alpha[p] = 235; added++; } }
        }
      }
    }
  }
  return added;
}

async function finishCutout(d, w, h, alphaArr, reason) {
  const n = w * h;
  const soft = await sharp(Buffer.from(alphaArr), { raw: { width: w, height: h, channels: 1 } })
    .median(5) // يزيل الزوائد والنتوءات الرفيعة على الحواف
    .blur(0.8).toColourspace("b-w").raw().toBuffer();
  if (soft.length !== n) return null;
  let x0 = w, y0 = h, x1 = -1, y1 = -1, fg = 0;
  const out = Buffer.from(d);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x; const a = soft[p];
    out[p * 4 + 3] = a;
    if (a > 40) { fg++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const ratio = fg / n;
  if (x1 <= x0 || y1 <= y0 || ratio < 0.02 || ratio > 0.92) return null;
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.03);
  const left = Math.max(0, x0 - pad), top = Math.max(0, y0 - pad);
  const width = Math.min(w, x1 + pad) - left, height = Math.min(h, y1 + pad) - top;
  const png = await sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left, top, width, height })
    .modulate({ saturation: 1.06 }).linear(1.04, -3)
    .png().toBuffer();
  return { buffer: png, processed: true, reason, width, height, foreground_ratio: Number(ratio.toFixed(3)), uncertain: Number((alphaArr.uncertain ?? 0).toFixed(3)), completed: alphaArr.completed || 0 };
}

function colorFromBorder(d, w, h) {
  let r = 0, g = 0, b = 0, n = 0;
  const add = (p) => { r += d[p * 4]; g += d[p * 4 + 1]; b += d[p * 4 + 2]; n++; };
  for (let x = 0; x < w; x++) { add(x); add((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { add(y * w); add(y * w + w - 1); }
  return [r / n, g / n, b / n];
}

function borderSpread(d, w, h, bg) {
  let sum = 0, n = 0;
  const add = (p) => {
    const a = d[p * 4] - bg[0], b = d[p * 4 + 1] - bg[1], c = d[p * 4 + 2] - bg[2];
    sum += a * a + b * b + c * c; n++;
  };
  for (let x = 0; x < w; x++) { add(x); add((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { add(y * w); add(y * w + w - 1); }
  return Math.sqrt(sum / n);
}

function floodMask(d, w, h, bg, tol) {
  const n = w * h;
  const t2 = tol * tol * 2.5;
  const mask = new Uint8Array(n);
  const stack = new Int32Array(n);
  let sp = 0;
  const push = (p) => {
    if (mask[p]) return;
    const q = p * 4;
    const a = d[q] - bg[0], b = d[q + 1] - bg[1], c = d[q + 2] - bg[2];
    if (a * a + b * b + c * c < t2) { mask[p] = 1; stack[sp++] = p; }
  };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (sp) {
    const p = stack[--sp];
    const x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < n - w) push(p + w);
  }
  return mask;
}

export async function cutoutProduct(buffer, { tolerance = null, segmenter = segmentWithLocalModel, keepOriginal = false, engine = "fast" } = {}) {
  const base = sharp(buffer, { failOn: "error", limitInputPixels: 40_000_000 }).rotate();
  const { data, info } = await base
    .resize({ width: WORK, height: WORK, fit: "inside", withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width: w, height: h } = info;
  const n = w * h;
  const d = data;

  const original = async (reason) => ({
    buffer: await sharp(d, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer(),
    processed: false,
    reason,
    width: w,
    height: h,
  });

  // المستخدم طلب الإبقاء على الصورة الأصلية كاملة بدون أي قص (لا يضيع أي جزء من المنتج)
  if (keepOriginal) return original("user_keep_original");

  // الصورة فيها شفافية أصلاً: نحتفظ بها كما هي
  if (d[3] < 250 && d[(w - 1) * 4 + 3] < 250 && d[(n - 1) * 4 + 3] < 250) {
    return { ...(await original("existing_alpha")), processed: true };
  }

  // قصّ دقيق اختياري (BiRefNet-lite): عند أي فشل يُسجَّل السبب ويكمل المسار الأساسي u2netp
  let preciseNote = null;
  if (engine === "precise") {
    try {
      const seg = await segmentPrecise(d, w, h);
      const alphaArr = await buildAlphaFromMask(seg.data, w, h, d, seg.size);
      const res = alphaArr ? await finishCutout(d, w, h, alphaArr, "birefnet_lite") : null;
      if (res) return { ...res, engine: "precise" };
      preciseNote = "precise_rejected";
    } catch (e) { preciseNote = String(e?.message || e).slice(0, 60); }
  }
  // المحاولة الأولى: النموذج المحلي
  try {
    const seg = await segmenter(d, w, h);
    // المقسّم يرجع Buffer 320×320 (u2netp) أو { data, size } لنماذج أكبر (BiRefNet 512)
    const mask = seg && seg.data ? seg.data : seg, msize = seg && seg.size ? seg.size : MODEL_SIZE;
    const alphaArr = mask ? await buildAlphaFromMask(mask, w, h, d, msize) : null;
    const res = alphaArr ? await finishCutout(d, w, h, alphaArr, "local_model") : null;
    if (res) return preciseNote ? { ...res, precise_fallback: preciseNote } : res;
  } catch (e) {
    console.warn("[studio] local segmentation unavailable:", String(e?.message || e).slice(0, 120));
  }

  const bg = colorFromBorder(d, w, h);
  // خلفية غير متجانسة (طاولة، نقوش، أغراض): لا نقص المنتج
  if (borderSpread(d, w, h, bg) > 38) return original("background_not_uniform");
  const tolerances = tolerance ? [tolerance] : [30, 42, 56];

  let mask = null;
  let fgRatio = 0;
  for (const tol of tolerances) {
    const m = floodMask(d, w, h, bg, tol);
    let fg = 0;
    for (let i = 0; i < n; i++) if (!m[i]) fg++;
    const ratio = fg / n;
    if (ratio > 0.03 && ratio < 0.85) { mask = m; fgRatio = ratio; break; }
  }
  if (!mask) return original("background_not_uniform");

  // ألفا: صفر للخلفية، 255 للمنتج، وحافة مقلّصة بمقدار بكسل لإزالة الهالة البيضاء
  const alpha = Buffer.alloc(n);
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (mask[p]) continue;
      const edge =
        (x > 0 && mask[p - 1]) || (x < w - 1 && mask[p + 1]) ||
        (y > 0 && mask[p - w]) || (y < h - 1 && mask[p + w]);
      alpha[p] = edge ? 0 : 255;
      if (!edge) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 <= x0 || y1 <= y0) return original("empty_foreground");

  // تنعيم الحواف
  const soft = await sharp(alpha, { raw: { width: w, height: h, channels: 1 } })
    .blur(1.1)
    .toColourspace("b-w")
    .raw()
    .toBuffer();
  if (soft.length !== n) return original("alpha_channel_mismatch");

  const out = Buffer.from(d);
  for (let p = 0; p < n; p++) out[p * 4 + 3] = soft[p];

  const pad = Math.round(Math.max(w, h) * 0.02);
  const left = Math.max(0, x0 - pad);
  const top = Math.max(0, y0 - pad);
  const width = Math.min(w, x1 + pad) - left;
  const height = Math.min(h, y1 + pad) - top;

  const png = await sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left, top, width, height })
    .modulate({ saturation: 1.06 })
    .linear(1.05, -4)
    .png()
    .toBuffer();

  return { buffer: png, processed: true, reason: "background_removed", width, height, foreground_ratio: Number(fgRatio.toFixed(3)) };
}

/** متوسط إضاءة بكسلات المنتج (0..1) لاختيار لوحة بتباين جيد */
export async function productLuminance(pngBuffer) {
  try {
    const { data, info } = await sharp(pngBuffer).resize({ width: 64, height: 64, fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let sum = 0, n = 0;
    for (let i = 0; i < info.width * info.height; i++) {
      if (data[i * 4 + 3] < 200) continue;
      sum += (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255; n++;
    }
    return n > 20 ? sum / n : null;
  } catch { return null; }
}

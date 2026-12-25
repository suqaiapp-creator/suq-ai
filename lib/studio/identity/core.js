/*
 * م0 — نواة الهويات الإعلانية (نموذج أولي). Canvas 2D فقط: يعمل على السيرفر (@napi-rs/canvas) وفي المتصفح بنفس الشيفرة.
 * لا نماذج ولا مكتبات إضافية ولا خدمات خارجية. المنتج يُرسم من صورته الحقيقية (قص + شفافية) بلا تلوين ولا تشويه.
 */
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = {
  out: (x) => 1 - Math.pow(1 - clamp(x), 3),
  inOut: (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; },
  back: (x) => { x = clamp(x); const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
  expo: (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(x))),
};
export function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s ^ (s >>> 15), s | 1)) >>> 0; s ^= s + Math.imul(s ^ (s >>> 7), s | 61); return ((s ^ (s >>> 14)) >>> 0) / 4294967296; }; }

export function hsl(h, s, l, a = 1) { return `hsla(${((h % 360) + 360) % 360},${Math.round(s * 100)}%,${Math.round(l * 100)}%,${a})`; }
export function rgbToHue([r, g, b]) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; }

/** نسخة ملوّنة صلبة من صورة (silhouette) */
export function tint(mk, src, color) { const c = mk(src.width, src.height), x = c.getContext("2d"); x.drawImage(src, 0, 0); x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height); return c; }
/*
 * تمويه Canvas خالص (بدون ctx.filter: غير موثوق في Safari/iPhone). يعمل في Node (@napi-rs/canvas) والمتصفح بنفس الكود.
 * الطريقة: تصغير بمعامل f → تمويه صندوقي ثنائي المرور (3 نقاط أفقي ثم عمودي، مرتين) على الصورة الصغيرة → تكبير ناعم.
 * أحجام الكانفس الوسيطة تُعاد استخدامها (ذاكرة الآيفون) ولا تُنشأ كانفس جديدة لكل إطار.
 */
let _mk = null;
export function setCanvasFactory(mk) { if (typeof mk === "function") _mk = mk; }
const _pool = new Map();
/** تحرير قماشات التمويه المخزّنة (تُستدعى بعد التصدير لتخفيف ذاكرة الآيفون) */
export function releaseBlurPool() { for (const c of _pool.values()) { try { c.width = 0; c.height = 0; } catch {} } _pool.clear(); }
function pooled(mk, w, h, slot) { const key = `${w}x${h}:${slot}`; let c = _pool.get(key); if (!c) { c = mk(w, h); _pool.set(key, c); if (_pool.size > 24) _pool.delete(_pool.keys().next().value); } const x = c.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = "source-over"; x.clearRect(0, 0, w, h); return c; }
/** يطبّق تمويهاً بنصف قطر r (بكسل الصورة الصغيرة) على الكانفس c (مع وسيط tmp بنفس الحجم) */
function boxPasses(c, tmp, r, iters) {
  const w = c.width, h = c.height, x = c.getContext("2d"), t = tmp.getContext("2d");
  for (let i = 0; i < iters; i++) {
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = "copy"; t.globalAlpha = 1; t.drawImage(c, 0, 0);
      // متوسط 3 نسخ مزاحة = جمع (lighter) بوزن 1/3 لكل نسخة (source-over لا يعطي متوسطاً خطياً عند الشفافية)
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "copy"; x.globalAlpha = 1; x.clearRect(0, 0, w, h);
      x.globalCompositeOperation = "lighter"; x.globalAlpha = 1 / 3; x.drawImage(tmp, -dx * r, -dy * r); x.drawImage(tmp, 0, 0); x.drawImage(tmp, dx * r, dy * r);
    }
  }
  x.globalAlpha = 1; x.globalCompositeOperation = "source-over";
}
const BLUR_K = 0.87; // معايرة مقابل ctx.filter (انظر scripts/_blurcmp.mjs و_blurcalib)
/** k = عدد التصغيرات إلى النصف (متوسط 2×2 دقيق بدل أخذ عينات متباعدة)، r = نصف قطر الصندوق على الصورة الصغيرة */
function plan(px) { let best = null; for (let k = 0; k <= 5; k++) { const f = 2 ** k, r = Math.max(1, Math.round(px * BLUR_K / (1.155 * f))); if (r > 5) continue; const err = Math.abs(1.155 * r * f - px * BLUR_K) / px; if (!best || err < best.err - 0.02 || (Math.abs(err - best.err) <= 0.02 && r > best.r)) best = { k, f, r, err, iters: 2 }; } return best || { k: 5, f: 32, r: 5, iters: 2 }; }
function halve(mk, from, fx, fy, fw, fh, tw, th, slot) { const c = pooled(mk, tw, th, slot), x = c.getContext("2d"); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high"; x.drawImage(from, fx, fy, fw, fh, 0, 0, tw, th); return c; }
/** ينسخ src إلى كانفس مموَّه بنفس الحجم، مع هامش pad حول الصورة (نفس عقد blurred القديم) */
export function blurred(mk, src, px) {
  const pad = Math.ceil(px * 3), w = src.width + pad * 2, h = src.height + pad * 2, c = mk(w, h), x = c.getContext("2d");
  if (px < 0.6) { x.drawImage(src, pad, pad); c.pad = pad; return c; }
  const { k, f, r, iters } = plan(px); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
  // المرحلة 0: src مزاحاً بالهامش داخل كانفس بحجم (w,h) مصغَّر تدريجياً
  let cw = Math.ceil(w / 2), ch = Math.ceil(h / 2), cur;
  if (k === 0) { cur = pooled(mk, w, h, "h0"); const cx = cur.getContext("2d"); cx.drawImage(src, pad, pad); }
  else { cur = pooled(mk, cw, ch, "h1"); const cx = cur.getContext("2d"); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = "high"; cx.drawImage(src, pad / 2, pad / 2, src.width / 2, src.height / 2); for (let i = 2; i <= k; i++) { const nw = Math.ceil(cw / 2), nh = Math.ceil(ch / 2); cur = halve(mk, cur, 0, 0, cw, ch, nw, nh, "h" + i); cw = nw; ch = nh; } }
  const lw = cur.width, lh = cur.height; boxPasses(cur, pooled(mk, lw, lh, "hb"), r, iters);
  x.drawImage(cur, 0, 0, lw, lh, 0, 0, w, h); c.pad = pad; return c;
}
/** يرسم المحتوى الذي ينتجه drawFn(x) ممَوَّهاً بـpx فوق c (يحلّ محل c.filter + رسم). opts: alpha, comp, mk */
export function softFill(c, W, H, px, drawFn, { alpha = 1, comp = "source-over", mk = _mk } = {}) {
  if (!mk) throw new Error("softFill: no canvas factory (call setCanvasFactory)");
  const { f, r, iters } = px < 0.6 ? { f: 1, r: 0, iters: 0 } : plan(px), lw = Math.max(2, Math.ceil(W / f)), lh = Math.max(2, Math.ceil(H / f));
  const a = pooled(mk, lw, lh, "sa"), ax = a.getContext("2d"); ax.save(); ax.scale(lw / W, lh / H); drawFn(ax); ax.restore();
  if (iters) boxPasses(a, pooled(mk, lw, lh, "sb"), r, iters);
  c.save(); c.globalAlpha = alpha; c.globalCompositeOperation = comp; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high"; c.drawImage(a, 0, 0, lw, lh, 0, 0, W, H); c.restore();
}
/** يرسم صورة/كانفس src ممَوَّهة بـpx فوق c بالحجم W×H */
export function softDraw(c, src, W, H, px, opts = {}) {
  const mk = opts.mk || _mk; if (!mk) throw new Error("softDraw: no canvas factory");
  const { k, f, r, iters } = plan(px); if (px < 0.6) return softFill(c, W, H, px, (x) => x.drawImage(src, 0, 0, W, H), opts);
  let cw = Math.ceil(W / 2), ch = Math.ceil(H / 2), cur;
  if (k === 0) { cur = pooled(mk, W, H, "d0"); cur.getContext("2d").drawImage(src, 0, 0, W, H); }
  else { cur = pooled(mk, cw, ch, "d1"); const cx = cur.getContext("2d"); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = "high"; cx.drawImage(src, 0, 0, W, H, 0, 0, cw, ch); for (let i = 2; i <= k; i++) { const nw = Math.ceil(cw / 2), nh = Math.ceil(ch / 2); cur = halve(mk, cur, 0, 0, cw, ch, nw, nh, "d" + i); cw = nw; ch = nh; } }
  boxPasses(cur, pooled(mk, cur.width, cur.height, "db"), r, iters);
  c.save(); c.globalAlpha = opts.alpha ?? 1; c.globalCompositeOperation = opts.comp || "source-over"; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high"; c.drawImage(cur, 0, 0, cur.width, cur.height, 0, 0, W, H); c.restore();
}

/** منتج جاهز: صورة + قاعدة + عرض نسبي */
export function prepProduct(mk, img) {
  const w = img.width, h = img.height, c = mk(w, h), x = c.getContext("2d"); x.drawImage(img, 0, 0);
  const sw = Math.min(200, w), sh = Math.round(h * sw / w), s = mk(sw, sh), sx = s.getContext("2d"); sx.drawImage(img, 0, 0, sw, sh);
  const d = sx.getImageData(0, 0, sw, sh).data;
  let top = sh, bot = -1, l = sw, r = -1;
  for (let y = 0; y < sh; y++) for (let xx = 0; xx < sw; xx++) if (d[(y * sw + xx) * 4 + 3] > 40) { if (y < top) top = y; if (y > bot) bot = y; if (xx < l) l = xx; if (xx > r) r = xx; }
  let bl = sw, br = -1; for (let y = Math.max(0, bot - Math.round(sh * 0.04)); y <= bot; y++) for (let xx = 0; xx < sw; xx++) if (d[(y * sw + xx) * 4 + 3] > 100) { if (xx < bl) bl = xx; if (xx > br) br = xx; }
  const bb = { x0: l / sw, x1: (r + 1) / sw, y0: top / sh, y1: (bot + 1) / sh };
  return { img, w, h, aspect: w / h, bb, base: { cx: ((bl + br + 1) / 2 / sw) || 0.5, w: ((br - bl + 1) / sw) || 0.6 }, sil: tint(mk, img, "#000") };
}

/** أفضل لقطة تفصيل داخل المنتج (تقع كلها فوق بكسلات المنتج): طاقة حواف + تشبّع، بنسبة aspect */
export function bestDetail(mk, P, { frac = 0.5, aspect = 1 } = {}) {
  const sw = 160, sh = Math.round(P.h * sw / P.w), c = mk(sw, sh), x = c.getContext("2d"); x.drawImage(P.img, 0, 0, sw, sh);
  const d = x.getImageData(0, 0, sw, sh).data, g = new Float32Array(sw * sh), a = new Uint8Array(sw * sh), sat = new Float32Array(sw * sh);
  for (let i = 0; i < sw * sh; i++) { const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2]; g[i] = 0.3 * r + 0.59 * gg + 0.11 * b; a[i] = d[i * 4 + 3] > 230 ? 1 : 0; sat[i] = Math.max(r, gg, b) - Math.min(r, gg, b); }
  const bw = (P.bb.x1 - P.bb.x0) * sw, bh = (P.bb.y1 - P.bb.y0) * sh;
  let ww = Math.max(16, Math.round(bw * frac)), hh = Math.round(ww / aspect); if (hh > bh * 0.9) { hh = Math.round(bh * 0.9); ww = Math.round(hh * aspect); }
  const x0 = Math.round(P.bb.x0 * sw), y0 = Math.round(P.bb.y0 * sh); let best = null;
  const step = 3;
  for (let yy = y0; yy + hh <= y0 + bh + 1; yy += step) for (let xx = x0; xx + ww <= x0 + bw + 1; xx += step) {
    let cov = 0, e = 0, s = 0, n = 0;
    for (let j = 0; j < hh; j += 2) for (let i = 0; i < ww; i += 2) { const k = (yy + j) * sw + xx + i; if (k + sw + 1 >= sw * sh) continue; cov += a[k]; n++; e += Math.abs(g[k + 1] - g[k]) + Math.abs(g[k + sw] - g[k]); s += sat[k]; }
    if (!n || cov / n < 0.965) continue;
    // يفضَّل المركز قليلاً (الشعار/الواجهة غالباً هناك)
    const cxn = (xx + ww / 2) / sw - 0.5, cyn = (yy + hh / 2) / sh - 0.5, score = (e / n) + 0.35 * (s / n) - 25 * (cxn * cxn + cyn * cyn);
    if (!best || score > best.score) best = { score, x: xx / sw * P.w, y: yy / sh * P.h, w: ww / sw * P.w, h: hh / sh * P.h };
  }
  return best || { x: P.bb.x0 * P.w, y: P.bb.y0 * P.h, w: (P.bb.x1 - P.bb.x0) * P.w, h: (P.bb.y1 - P.bb.y0) * P.h * 0.6 };
}

/** يرسم المنتج بقاعدته عند (cx, baseY) وارتفاعه h (ارتفاع الصندوق المحيط الفعلي)؛ يرجع المستطيل الفعلي */
export function productRect(P, { cx, baseY, h, scale = 1 }) {
  const bbH = (P.bb.y1 - P.bb.y0), ph = (h / bbH) * scale, pw = ph * P.aspect;
  const left = cx - (P.base.cx) * pw, top = baseY - P.bb.y1 * ph;
  return { x: left, y: top, w: pw, h: ph, baseY, bx0: left + P.bb.x0 * pw, bx1: left + P.bb.x1 * pw, by0: top + P.bb.y0 * ph, by1: baseY };
}
export function drawProduct(c, P, R, { rot = 0, alpha = 1 } = {}) {
  c.save(); c.globalAlpha = alpha;
  if (rot) { c.translate(R.x + R.w * P.base.cx, R.baseY); c.rotate(rot); c.translate(-(R.x + R.w * P.base.cx), -R.baseY); }
  c.drawImage(P.img, R.x, R.y, R.w, R.h); c.restore();
}

/** مسح لمعان يتبع شكل المنتج فقط: شريط مائل يمرّ بتقدم u (0..1) */
export function sheen(mk, c, P, R, u, { color = "255,255,255", width = 0.22, strength = 0.55, angle = 0.35 } = {}) {
  if (u <= 0 || u >= 1) return;
  const w = Math.max(2, Math.round(R.w)), h = Math.max(2, Math.round(R.h)), t = mk(w, h), x = t.getContext("2d");
  x.drawImage(P.img, 0, 0, w, h); x.globalCompositeOperation = "source-in";
  const pos = lerp(-width, 1 + width, u) * (w + h * angle) - h * angle * 0.5;
  const g = x.createLinearGradient(pos - w * width, 0, pos + w * width + h * angle, h * 0 + 0);
  g.addColorStop(0, `rgba(${color},0)`); g.addColorStop(0.5, `rgba(${color},${strength})`); g.addColorStop(1, `rgba(${color},0)`);
  x.setTransform(1, 0, -angle, 1, h * angle * 0.5, 0); x.fillStyle = g; x.fillRect(-h * angle * 2, 0, w + h * angle * 4, h); x.setTransform(1, 0, 0, 1, 0, 0);
  c.save(); c.globalCompositeOperation = "lighter"; c.drawImage(t, R.x, R.y); c.restore();
}

/** ضجيج حبيبي يُرسم مرة واحدة ويُكرَّر */
export function grainTile(mk, seed = 7, size = 256, amp = 26) { const c = mk(size, size), x = c.getContext("2d"), im = x.createImageData(size, size), r = rng(seed); for (let i = 0; i < size * size; i++) { const v = 128 + (r() - 0.5) * amp * 2; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; } x.putImageData(im, 0, 0); return c; }
export function overlayGrain(c, tile, W, H, alpha = 0.06, mode = "overlay") { c.save(); c.globalAlpha = alpha; c.globalCompositeOperation = mode; const p = c.createPattern(tile, "repeat"); c.fillStyle = p; c.fillRect(0, 0, W, H); c.restore(); }

export function vignette(c, W, H, a = 0.55, inner = 0.45) { const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * inner, W / 2, H / 2, Math.hypot(W, H) * 0.55); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${a})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }

/** نص متعدد الأسطر مع التفاف بعرض أقصى؛ يرجع {lines, size, h}. RTL يعالجه المحرك (direction). */
export function fitText(c, text, font, maxW, maxSize, minSize, maxLines = 2) {
  for (let s = maxSize; s >= minSize; s -= 2) {
    c.font = font.replace("{s}", s);
    const words = String(text).split(/\s+/), lines = []; let cur = "";
    for (const w of words) { const t = cur ? cur + " " + w : w; if (c.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } }
    if (cur) lines.push(cur);
    if (lines.length <= maxLines && lines.every((l) => c.measureText(l).width <= maxW * 1.001)) return { lines, size: s };
  }
  c.font = font.replace("{s}", minSize); return { lines: [String(text)], size: minSize };
}
export function drawLines(c, lines, x, y, size, lh = 1.15, align = "center") { c.textAlign = align; c.textBaseline = "alphabetic"; lines.forEach((l, i) => c.fillText(l, x, y + i * size * lh)); return lines.length * size * lh; }

/** تخطيط حسب المقاس: يرجع {kind, W, H} + صناديق منتج/نص مبدئية تحترم نسبة المنتج */
export const FORMATS = { "1:1": [1080, 1080], "4:5": [1080, 1350], "9:16": [1080, 1920], "16:9": [1920, 1080] };
export const kindOf = (W, H) => (W / H > 1.3 ? "land" : W / H < 0.7 ? "tall" : H > W ? "port" : "sq");

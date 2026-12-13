/*
 * ZAHLA Professional Templates — أدوات مشتركة (Canvas 2D فقط، بلا أي أصول خارجية ولا API).
 * كل شيء حتمي: نفس (المنتج + النص + اللغة + t) = نفس الإطار تماماً، فيصلح للمعاينة والتصدير إطاراً إطاراً.
 */
export const FORMATS = { "1:1": [1080, 1080], "4:5": [1080, 1350], "9:16": [1080, 1920], "16:9": [1920, 1080] };

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const prog = (t, a, b) => clamp((t - a) / (b - a));
export const eOut = (x) => 1 - Math.pow(1 - x, 3);
export const eOut5 = (x) => 1 - Math.pow(1 - x, 5);
export const eInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const eBack = (x, s = 1.70158) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
export const eElastic = (x) => (x === 0 || x === 1 ? x : Math.pow(2, -9 * x) * Math.sin((x * 10 - 0.75) * (2 * Math.PI) / 3) + 1);

export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const AR_DIG = "٠١٢٣٤٥٦٧٨٩";
export const toAr = (s) => String(s).replace(/[0-9]/g, (d) => AR_DIG[+d]);
const fromAr = (s) => String(s || "").replace(/[٠-٩]/g, (d) => AR_DIG.indexOf(d));
export const numOf = (s) => { const n = parseFloat(fromAr(s).replace(/[^\d.]/g, "")); return Number.isFinite(n) ? n : null; };
export function money(v, lang) { const n = numOf(v); if (n == null) return ""; let s = Number.isInteger(n) ? String(n) : n.toFixed(2); s = s.replace(/\B(?=(\d{3})+(?!\d))/g, lang === "ar" ? "\u066C" : ",").replace(/(\.\d+)$/, (m) => m); return lang === "ar" ? toAr(s.replace(".", "\u066B")) : s; }
export const currencyOf = (lang, copy) => copy.currency || (lang === "ar" ? "درهم" : "AED");

/* خصم: يُحسب من السعرين فقط (مصدر الحقيقة)؛ لا نسبة بلا سعر قديم صالح */
export function discountOf(copy) {
  const o = numOf(copy.oldPrice), p = numOf(copy.price);
  if (o == null || p == null || p <= 0 || o <= p) return null;
  const pct = Math.round(((o - p) / o) * 100);
  return pct >= 1 && pct <= 90 ? pct : null;
}

export const hex = (h, a = 1) => { const n = parseInt(h.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
export function mix(h1, h2, t) { const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16); const f = (s) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, t)); return `rgb(${f(16)},${f(8)},${f(0)})`; }

/* ---------- نص ---------- */
export function setF(c, font, size, weight = 400) { c.font = `${weight} ${Math.round(size)}px ${font}`; }
export function textW(c, s, font, size, weight, ls = 0) { setF(c, font, size, weight); try { c.letterSpacing = ls ? ls + "px" : "0px"; } catch {} const w = c.measureText(s).width; try { c.letterSpacing = "0px"; } catch {} return w; }
export function fit(c, s, font, size, weight, maxW, ls = 0, min = 0.5) { let z = size; while (z > size * min && textW(c, s, font, z, weight, ls * (z / size)) > maxW) z -= 2; return z; }
export function wrap(c, s, font, size, weight, maxW, maxLines = 2, ls = 0) {
  const words = String(s).split(/\s+/).filter(Boolean), lines = []; let cur = "";
  for (const w of words) { const t = cur ? cur + " " + w : w; if (textW(c, t, font, size, weight, ls) <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { const keep = lines.slice(0, maxLines - 1), rest = lines.slice(maxLines - 1).join(" "); keep.push(rest); return keep; }
  return lines;
}
/** يرسم سطراً: align = left|center|right بالنسبة لـ x (يُحترم RTL عبر direction) */
export function text(c, s, x, y, { font, size, weight = 400, color = "#fff", align = "center", rtl = false, ls = 0, alpha = 1, shadow = null, stroke = null, strokeW = 0, grad = null, baseline = "middle" }) {
  if (!s || alpha <= 0) return;
  c.save(); setF(c, font, size, weight); c.direction = rtl ? "rtl" : "ltr"; c.textAlign = align; c.textBaseline = baseline; c.globalAlpha *= alpha;
  try { c.letterSpacing = ls ? ls + "px" : "0px"; } catch {}
  if (shadow) { c.shadowColor = shadow.color; c.shadowBlur = shadow.blur || 0; c.shadowOffsetX = shadow.x || 0; c.shadowOffsetY = shadow.y || 0; }
  if (stroke && strokeW) { c.lineJoin = "round"; c.strokeStyle = stroke; c.lineWidth = strokeW; c.strokeText(s, x, y); c.shadowColor = "transparent"; }
  c.fillStyle = grad || color; c.fillText(s, x, y);
  try { c.letterSpacing = "0px"; } catch {}
  c.restore();
}

/* ---------- ظلال/انعكاس/إضاءة منتج ---------- */
export function prepProduct(makeCanvas, product, dw, dh, { keyLeft = true, rim = "#ffffff", rimA = 0.35, ao = 0.18 } = {}) {
  dw = Math.max(2, Math.round(dw)); dh = Math.max(2, Math.round(dh));
  const lit = makeCanvas(dw, dh), lc = lit.getContext("2d");
  lc.imageSmoothingQuality = "high"; lc.drawImage(product, 0, 0, dw, dh);
  // إضاءة لطيفة فقط (لا تغيّر ألوان المنتج ولا شعاره): تدرّج مفتاح خفيف + ظل تماس سفلي + هلال حافة
  lc.globalCompositeOperation = "source-atop";
  const g = lc.createLinearGradient(keyLeft ? 0 : dw, 0, keyLeft ? dw : 0, 0);
  g.addColorStop(0, "rgba(255,255,255,0.10)"); g.addColorStop(0.55, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,0.16)");
  lc.fillStyle = g; lc.fillRect(0, 0, dw, dh);
  const a = lc.createLinearGradient(0, dh * 0.72, 0, dh); a.addColorStop(0, "rgba(0,0,0,0)"); a.addColorStop(1, `rgba(0,0,0,${ao})`); lc.fillStyle = a; lc.fillRect(0, 0, dw, dh);
  lc.globalCompositeOperation = "source-over";
  const rw = Math.max(2, dw * 0.009), r = makeCanvas(dw, dh), rc = r.getContext("2d");
  rc.drawImage(product, 0, 0, dw, dh); rc.globalCompositeOperation = "destination-out"; rc.drawImage(product, (keyLeft ? 1 : -1) * rw, rw * 0.4, dw, dh);
  rc.globalCompositeOperation = "source-in"; rc.fillStyle = rim; rc.fillRect(0, 0, dw, dh);
  lc.globalAlpha = rimA; lc.drawImage(r, 0, 0); lc.globalAlpha = 1;
  // انعكاس (مقلوب يتلاشى)
  const rh = Math.round(dh * 0.5), rf = makeCanvas(dw, rh), fc = rf.getContext("2d");
  fc.save(); fc.scale(1, -1); fc.drawImage(product, 0, -dh, dw, dh); fc.restore();
  fc.globalCompositeOperation = "destination-in"; const gg = fc.createLinearGradient(0, 0, 0, rh); gg.addColorStop(0, "rgba(0,0,0,0.8)"); gg.addColorStop(0.5, "rgba(0,0,0,0.22)"); gg.addColorStop(1, "rgba(0,0,0,0)"); fc.fillStyle = gg; fc.fillRect(0, 0, dw, rh);
  return { lit, refl: rf, dw, dh };
}
export function productRect(product, maxW, maxH) { const ar = (product.naturalWidth || product.width) / (product.naturalHeight || product.height); let dw = maxW, dh = dw / ar; if (dh > maxH) { dh = maxH; dw = dh * ar; } return { dw, dh }; }

/** ظل تماس بيضاوي ناعم تحت المنتج (يتقلص ويخفّ مع ارتفاعه) */
export function contactShadow(c, cx, y, w, { alpha = 0.55, lift = 0, color = "0,0,0", squash = 0.16 } = {}) {
  const k = 1 - clamp(lift / 200) * 0.45; c.save(); c.translate(cx, y); c.scale(1, squash);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, w * 0.55 * k); g.addColorStop(0, `rgba(${color},${alpha * k})`); g.addColorStop(0.55, `rgba(${color},${alpha * k * 0.45})`); g.addColorStop(1, `rgba(${color},0)`);
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, w * 0.55 * k, 0, Math.PI * 2); c.fill(); c.restore();
}
export function glow(c, x, y, r, color, a = 1, comp = "lighter") { c.save(); c.globalCompositeOperation = comp; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, hex(color, a)); g.addColorStop(1, hex(color, 0)); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.restore(); }
export function grain(makeCanvas, W, H, seed, amt = 0.06) { const s = 256, g = makeCanvas(s, s), c = g.getContext("2d"), id = c.createImageData(s, s), r = rng(seed); for (let i = 0; i < s * s; i++) { const v = 128 + (r() - 0.5) * 255 * amt * 4; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; } c.putImageData(id, 0, 0); return g; }
export function vignette(c, W, H, a = 0.5, inner = 0.45) { const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * inner, W / 2, H / 2, Math.hypot(W, H) * 0.55); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${a})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }

/** هندسة التخطيط المشتركة */
export function geom(W, H) { const ori = W > H * 1.3 ? "land" : H > W * 1.6 ? "tall" : H > W * 1.1 ? "por" : "sq"; return { W, H, ori, u: Math.min(W, H) / 1080 }; }

/** إيقاع ظهور العناصر (ثوانٍ): يتناسب مع المدة D (15 ث للفيديو) */
export function beats(D) { const k = D / 15; return { prod: [0.2 * k, 1.8 * k], title: [0.9 * k, 1.9 * k], sub: [1.3 * k, 2.2 * k], feat: [3.6 * k, 4.2 * k, 4.8 * k], price: [7.4 * k, 8.4 * k], disc: [8.0 * k, 8.9 * k], cta: [9.6 * k, 10.4 * k], brand: [11 * k, 12 * k] }; }

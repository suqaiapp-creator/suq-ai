/*
 * Zahla Creative Recipes — وحدات مشتركة (Canvas 2D فقط، بلا صور خلفية ولا خدمات ولا نماذج).
 * كل وحدة: دالة نقية تأخذ (ctx, زمن، معاملات) وتُرسم بعتاد المتصفح أو السيرفر.
 * لا تلمس بكسلات المنتج إلا وحدتان: rim (حافة ضوء رقيقة داخل المحيط) وglint (لمعة ضيقة مسقوفة).
 */
import { clamp, lerp, ease, rng, hsl, blurred, tint, TAU, softFill, softDraw } from "../identity/core.js";
export { clamp, lerp, ease, rng, hsl, blurred, tint, TAU, softFill, softDraw };

const fract = (x) => x - Math.floor(x);

/* ---------- سبرايتات ناعمة تُبنى مرة واحدة ---------- */
const _sprites = new Map();
export function softSprite(mk, size = 128, stops = [[0, 1], [0.4, 0.45], [1, 0]]) {
  const key = size + JSON.stringify(stops);
  if (_sprites.has(key)) return _sprites.get(key);
  const c = mk(size, size), x = c.getContext("2d"), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, a] of stops) g.addColorStop(o, `rgba(255,255,255,${a})`);
  x.fillStyle = g; x.fillRect(0, 0, size, size); _sprites.set(key, c); return c;
}
const _tintCache = new Map();
export function coloredSprite(mk, color, size = 128, stops) {
  const key = color + size + (stops ? JSON.stringify(stops) : "");
  if (_tintCache.has(key)) return _tintCache.get(key);
  const s = softSprite(mk, size, stops), c = mk(size, size), x = c.getContext("2d");
  x.drawImage(s, 0, 0); x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, size, size); _tintCache.set(key, c); return c;
}

/* ---------- خلفيات ---------- */
/** تدرج مشهد: جدار بإضاءة خلفية شعاعية + أرضية. stops بالألوان الجاهزة */
export function wallAndFloor(c, W, H, { floorY, wall = ["#07070a", "#07070a"], glowAt = [0.5, 0.4], glowColor = "rgba(255,200,120,0.3)", glowR = 0.9, floor = ["#1a1a20", "#040406"], floorSheen = 0.0 }) {
  const g0 = c.createLinearGradient(0, 0, 0, floorY); g0.addColorStop(0, wall[0]); g0.addColorStop(1, wall[1]); c.fillStyle = g0; c.fillRect(0, 0, W, floorY + 1);
  const rg = c.createRadialGradient(W * glowAt[0], H * glowAt[1], 0, W * glowAt[0], H * glowAt[1], W * glowR);
  rg.addColorStop(0, glowColor); rg.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = rg; c.fillRect(0, 0, W, floorY + 1);
  const g1 = c.createLinearGradient(0, floorY, 0, H); g1.addColorStop(0, floor[0]); g1.addColorStop(1, floor[1]); c.fillStyle = g1; c.fillRect(0, floorY, W, H - floorY);
  if (floorSheen > 0) { const hl = c.createLinearGradient(0, 0, W, 0); hl.addColorStop(0, "rgba(255,255,255,0)"); hl.addColorStop(0.5, `rgba(255,255,255,${floorSheen})`); hl.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = hl; c.fillRect(0, floorY - 1, W, 2); }
}

/** شبكة نجمية ثمانية (مشربية) مولّدة بالكود: لوح ضوء دافئ تقطعه الخطوط، يتلاشى نحو الحواف */
export function latticeWindow(mk, W, H, rect, { cell, line = 0.07, light = "rgba(255,190,100,0.85)", dark = "rgba(30,12,2,0.92)", fade = 0.55 }) {
  const c = mk(W, H), x = c.getContext("2d"), { x0, y0, w, h } = rect;
  x.save(); x.beginPath(); x.rect(x0, y0, w, h); x.clip();
  x.fillStyle = light; x.fillRect(x0, y0, w, h);
  x.strokeStyle = dark; x.lineWidth = Math.max(2, cell * line); x.lineJoin = "miter";
  const r = cell / 2;
  for (let cy = y0 - cell; cy < y0 + h + cell; cy += cell) for (let cx = x0 - cell; cx < x0 + w + cell; cx += cell) {
    x.beginPath(); x.rect(cx - r * 0.72, cy - r * 0.72, r * 1.44, r * 1.44); x.stroke();
    x.save(); x.translate(cx, cy); x.rotate(Math.PI / 4); x.beginPath(); x.rect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44); x.stroke(); x.restore();
    x.beginPath(); x.arc(cx, cy, r * 0.22, 0, TAU); x.stroke();
  }
  x.restore();
  // تلاشي الحواف نحو الجدار (قناع شعاعي) فتبدو نافذة مضيئة لا مستطيلاً
  x.save(); x.globalCompositeOperation = "destination-in";
  const m = x.createRadialGradient(x0 + w * 0.42, y0 + h * 0.4, 0, x0 + w * 0.42, y0 + h * 0.4, Math.max(w, h) * fade);
  m.addColorStop(0, "rgba(0,0,0,1)"); m.addColorStop(0.55, "rgba(0,0,0,0.85)"); m.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = m; x.fillRect(0, 0, W, H); x.restore();
  return blurred(mk, c, Math.max(1.5, cell * 0.045));
}

/** نقشة هندسية دقيقة على سطح (أرضية خشب/قماش) — خطوط أفقية بخدوش عشوائية */
export function woodSurface(mk, W, H, y0, { seed = 4, base = ["#2a1608", "#120802"], grain = 0.07 } = {}) {
  const c = mk(W, H), x = c.getContext("2d"), r = rng(seed), g = x.createLinearGradient(0, y0, 0, H);
  g.addColorStop(0, base[0]); g.addColorStop(1, base[1]); x.fillStyle = g; x.fillRect(0, y0, W, H - y0);
  x.lineCap = "round";
  for (let i = 0; i < 220; i++) { const yy = y0 + r() * (H - y0), len = W * (0.2 + r() * 0.7), xx = r() * W - len * 0.2, a = grain * (0.3 + r() * 0.9); x.strokeStyle = r() > 0.5 ? `rgba(255,190,110,${a})` : `rgba(0,0,0,${a * 1.6})`; x.lineWidth = 0.6 + r() * 2.2 * (yy / H); x.beginPath(); x.moveTo(xx, yy); x.bezierCurveTo(xx + len * 0.3, yy + (r() - 0.5) * 6, xx + len * 0.7, yy + (r() - 0.5) * 6, xx + len, yy + (r() - 0.5) * 3); x.stroke(); }
  return c;
}

/** شبكة منظورية ناعمة لأرضية تقنية (خطوط تتقارب نحو الأفق) */
export function perspectiveGrid(c, W, H, floorY, { color = "rgba(80,160,255,0.35)", t = 0, lines = 14, speed = 0.12, vanish = 0.5 } = {}) {
  c.save(); c.beginPath(); c.rect(0, floorY, W, H - floorY); c.clip(); c.lineWidth = Math.max(1, W * 0.0013);
  const vx = W * vanish;
  for (let i = -lines; i <= lines; i++) { const bx = vx + (i / lines) * W * 1.6, g = c.createLinearGradient(0, floorY, 0, H); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.35, color); g.addColorStop(1, color); c.strokeStyle = g; c.beginPath(); c.moveTo(vx + (i / lines) * W * 0.02, floorY); c.lineTo(bx, H); c.stroke(); }
  for (let k = 0; k < 9; k++) { const f = fract(k / 9 - t * speed), y = floorY + (H - floorY) * (f * f), a = (0.15 + f * 0.85); c.strokeStyle = color.replace(/[\d.]+\)$/, `${0.3 * a})`); c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  c.restore();
}

/* ---------- ظل وانعكاس ---------- */
/** انعكاس أرضية: المنتج مقلوباً حول خط القاعدة مع تلاشٍ وتمويه خفيف */
export function buildReflection(mk, P, { depth = 0.62, strength = 0.55, blur = 1.4 } = {}) {
  const bh = (P.bb.y1 - P.bb.y0) * P.h, rh = Math.ceil(bh * depth), y1 = P.bb.y1 * P.h, c = mk(P.w, rh), x = c.getContext("2d");
  x.save(); x.scale(1, -1); x.drawImage(P.img, 0, -y1, P.w, P.h); x.restore();
  x.globalCompositeOperation = "destination-in"; const g = x.createLinearGradient(0, 0, 0, rh); g.addColorStop(0, `rgba(0,0,0,${strength})`); g.addColorStop(0.5, `rgba(0,0,0,${strength * 0.2})`); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, P.w, rh);
  const out = blurred(mk, c, blur); out.pad = Math.ceil(blur * 3); return out;
}
export function drawReflection(c, refl, P, R, alpha = 1) {
  const sc = R.h / P.h; c.save(); c.globalAlpha = alpha; c.drawImage(refl, R.x - refl.pad * sc, R.baseY - refl.pad * sc, refl.width * sc, refl.height * sc); c.restore();
}

/**
 * ظل واقعي مرتبط بشكل القاعدة الفعلية: (1) ظل تلامس ضيق داكن بعرض القاعدة،
 * (2) ظل مسقوط من صورة المنتج نفسه مضغوطاً ومائلاً بعيداً عن الضوء، (3) هالة محيطة ناعمة.
 * المنتج يغطّي ظله بدءاً من القاعدة تماماً فلا يبقى فراغ (يعالج «الطفو»).
 */
export function drawGroundShadow(mk, c, P, R, { lightDir = -1, k = 0.2, len = 0.55, strength = 0.8, softness = 1, floorY = R.baseY } = {}) {
  const bw = R.w * P.base.w, bcx = R.x + R.w * P.base.cx;
  // (2) المسقوط: نسخة المنتج مضغوطة (k) ومائلة بعيداً عن الضوء، مثبّتة على خط القاعدة، تتلاشى مع الارتفاع
  const sw = Math.max(2, Math.round(R.w)), sh = Math.max(2, Math.round(R.h)), skew = -lightDir * len, y1px = ((R.baseY - R.y) / R.h) * sh;
  const margin = Math.ceil(Math.abs(skew) * y1px) + 6, tw = sw + margin * 2, th = Math.ceil(k * y1px) + 10, t = mk(tw, th), x = t.getContext("2d"), baseT = th - 4;
  x.setTransform(1, 0, -skew, k, margin + skew * y1px, baseT - k * y1px); x.drawImage(P.sil, 0, 0, sw, sh); x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = "destination-in"; const fg = x.createLinearGradient(0, baseT, 0, 0); fg.addColorStop(0, "rgba(0,0,0,1)"); fg.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = fg; x.fillRect(0, 0, tw, th);
  const bl = blurred(mk, t, Math.max(2, R.w * 0.012 * softness));
  c.save(); c.globalAlpha = strength * 0.6; c.drawImage(bl, R.x - margin - bl.pad, R.baseY - baseT - bl.pad); c.restore();
  // (0) انسداد الضوء عند خط التلامس: شريط داكن ضيق يبدأ فوق القاعدة قليلاً فيُلغي مظهر «المنتج المعلّق»
  { const oy = R.baseY - R.h * 0.004, rx = bw * 0.54, ry = Math.max(2, bw * 0.05); c.save(); c.translate(bcx, oy); c.scale(1, ry / rx); const o = c.createRadialGradient(0, 0, 0, 0, 0, rx); o.addColorStop(0, `rgba(0,0,0,${0.85 * strength})`); o.addColorStop(0.7, `rgba(0,0,0,${0.55 * strength})`); o.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = o; c.beginPath(); c.arc(0, 0, rx, 0, Math.PI * 2); c.fill(); c.restore(); }
  // (1) تلامس
  const g = c.createRadialGradient(bcx, R.baseY, 0, bcx, R.baseY, bw * 0.62);
  g.addColorStop(0, `rgba(0,0,0,${0.9 * strength})`); g.addColorStop(0.55, `rgba(0,0,0,${0.5 * strength})`); g.addColorStop(1, "rgba(0,0,0,0)");
  c.save(); c.translate(0, R.baseY); c.scale(1, 0.12); c.translate(0, -R.baseY); c.fillStyle = g; c.fillRect(bcx - bw, R.baseY - bw, bw * 2, bw * 2); c.restore();
  // (3) هالة
  const g2 = c.createRadialGradient(bcx, R.baseY, 0, bcx, R.baseY, bw * 1.5); g2.addColorStop(0, `rgba(0,0,0,${0.35 * strength})`); g2.addColorStop(1, "rgba(0,0,0,0)");
  c.save(); c.translate(0, R.baseY); c.scale(1, 0.2); c.translate(0, -R.baseY); c.fillStyle = g2; c.fillRect(bcx - bw * 1.6, R.baseY - bw * 1.6, bw * 3.2, bw * 3.2); c.restore();
}

/* ---------- إضاءة على المنتج (الوحدتان الوحيدتان اللتان تلمسان بكسلاته) ---------- */
/** حافة ضوء رقيقة داخل المحيط من جهة الضوء: silhouette ناقص نسخة مزاحة → شريط، مقصوص بقناع المنتج */
export function buildRim(mk, P, R, { color = "255,200,120", side = 1, width = 0.012, blur = 1.2 } = {}) {
  const w = Math.max(2, Math.round(R.w)), h = Math.max(2, Math.round(R.h)), d = Math.max(2, Math.round(R.h * width)), c = mk(w, h), x = c.getContext("2d");
  x.drawImage(P.sil, 0, 0, w, h); x.globalCompositeOperation = "source-in"; x.fillStyle = `rgb(${color})`; x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = "destination-out"; x.drawImage(P.sil, -side * d, d * 0.35, w, h);
  const b = blurred(mk, c, blur), m = mk(w, h), mx = m.getContext("2d"); mx.drawImage(b, -b.pad, -b.pad);
  mx.globalCompositeOperation = "destination-in"; mx.drawImage(P.img, 0, 0, w, h); return m;
}
export function drawRim(c, rim, R, alpha = 0.5) { c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = alpha; c.drawImage(rim, R.x, R.y); c.restore(); }

/** لمعة ضيقة تتبع شكل المنتج فقط. القوة مسقوفة وتقلّ مع سطوع المنتج كي لا تمسح التفاصيل (D-1). */
export function glint(mk, c, P, R, u, { color = "255,235,200", width = 0.06, strength = 0.28, angle = 0.35, lum = 0.4, cap = 0.34 } = {}) {
  if (u <= 0 || u >= 1) return;
  const k = Math.min(cap, strength) * (1 - clamp(lum) * 0.7) * Math.sin(Math.PI * clamp(u));
  if (k < 0.01) return;
  const w = Math.max(2, Math.round(R.w)), h = Math.max(2, Math.round(R.h)), t = mk(w, h), x = t.getContext("2d");
  x.drawImage(P.img, 0, 0, w, h); x.globalCompositeOperation = "source-in";
  const span = w + h * angle, pos = lerp(-width * span, span * (1 + width), u);
  const g = x.createLinearGradient(pos - span * width, 0, pos + span * width, 0);
  g.addColorStop(0, `rgba(${color},0)`); g.addColorStop(0.5, `rgba(${color},${k})`); g.addColorStop(1, `rgba(${color},0)`);
  x.setTransform(1, 0, -angle, 1, h * angle * 0.5, 0); x.fillStyle = g; x.fillRect(-h * angle * 2, 0, w + h * angle * 4, h); x.setTransform(1, 0, 0, 1, 0, 0);
  c.save(); c.globalCompositeOperation = "lighter"; c.drawImage(t, R.x, R.y); c.restore();
}

/** هالة خلف المنتج بشكله (خارج بكسلاته) */
export function backGlow(mk, c, P, R, { color = "#38f", size = 0.04, alpha = 0.6, cache = null } = {}) {
  let g = cache?.g; if (!g) { const w = Math.max(2, Math.round(R.w)), h = Math.max(2, Math.round(R.h)); const s = mk(w, h), sx = s.getContext("2d"); sx.drawImage(P.sil, 0, 0, w, h); sx.globalCompositeOperation = "source-in"; sx.fillStyle = color; sx.fillRect(0, 0, w, h); g = blurred(mk, s, Math.max(3, R.h * size)); if (cache) cache.g = g; }
  c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = alpha; c.drawImage(g, R.x - g.pad, R.y - g.pad, g.width, g.height); c.restore();
}

/* ---------- دخان إجرائي ---------- */
/** خيوط دخان تصاعدية: عشرات «نفخات» ناعمة على مسار متعرج، تتحرك مع الزمن وتتسع وتتلاشى. */
export function smoke(mk, c, t, { x0, y0, height, drift = 0.08, color = "255,240,220", alpha = 0.16, wisps = 3, seed = 3, puffs = 72, spread = 0.12, speed = 0.07, scale = 1 }) {
  const spr = coloredSprite(mk, `rgb(${color})`, 96, [[0, 0.9], [0.5, 0.35], [1, 0]]), r = rng(seed);
  c.save(); c.globalCompositeOperation = "lighter";
  for (let w = 0; w < wisps; w++) {
    const ph = r() * TAU, fr = 2.2 + r() * 2.4, amp = height * (drift * (0.7 + r() * 0.8)), sp = speed * (0.8 + r() * 0.5), xo = (r() - 0.5) * height * spread, sz = height * (0.02 + r() * 0.016) * scale;
    for (let i = 0; i < puffs; i++) {
      const s = fract(i / puffs - t * sp + w * 0.31), e = Math.sin(Math.PI * s);
      const turb = Math.sin(s * 9 + ph + t * 0.7) * 0.45 + Math.sin(s * 21 + w * 2 + t * 1.3) * 0.2;
      const px = x0 + xo + Math.sin(s * fr * Math.PI + ph + t * 0.45) * amp * (0.35 + s) + turb * amp * s, py = y0 - s * height;
      const rad = sz * (0.5 + s * 2.2), a = alpha * e * e * (0.55 + 0.45 * Math.sin(i * 1.7 + t * 0.8)) * 0.55;
      if (a < 0.004) continue; c.globalAlpha = a; c.drawImage(spr, px - rad, py - rad, rad * 2, rad * 2);
    }
  }
  c.restore();
}

/* ---------- جسيمات ---------- */
/** جسيمات عائمة: ذرات/شرر/غبار. العمق يحدد الحجم والتمويه (قريب = أكبر وأنعم). حتمية بالبذرة والزمن. */
export function particles(mk, c, t, W, H, { n = 40, seed = 5, color = "255,210,140", rise = 0.03, sway = 0.02, size = [0.8, 2.6], alpha = [0.15, 0.7], twinkle = 1.4, bokeh = 0, area = [0, 0, 1, 1], glow = true } = {}) {
  const r = rng(seed), spr = coloredSprite(mk, `rgb(${color})`, 64, [[0, 1], [0.35, 0.6], [1, 0]]);
  c.save(); c.globalCompositeOperation = "lighter";
  for (let i = 0; i < n; i++) {
    const bx = r(), by = r(), z = r(), sp = 0.4 + r() * 1.2, ph = r() * TAU, sz = lerp(size[0], size[1], z) * (W / 1080), a0 = lerp(alpha[0], alpha[1], r());
    const isB = bokeh > 0 && z > 1 - bokeh;
    const yy = fract(by - t * rise * sp * (0.5 + z)), xx = bx + Math.sin(t * 0.7 * sp + ph) * sway * (0.5 + z);
    const px = (area[0] + xx * area[2]) * W, py = (area[1] + yy * area[3]) * H, edge = Math.sin(Math.PI * yy);
    const a = a0 * edge * (0.55 + 0.45 * Math.sin(t * twinkle * sp + ph)); if (a < 0.01) continue;
    const rad = isB ? sz * 7 : sz * (glow ? 3.2 : 1.4); c.globalAlpha = isB ? a * 0.3 : a; c.drawImage(spr, px - rad, py - rad, rad * 2, rad * 2);
  }
  c.restore();
}

/* ---------- خطوط ضوء منحنية ---------- */
/** أشرطة ضوئية منحنية تعبر المشهد وتتحرك: توهج عريض + قلب ساطع. ألوان متعددة. */
export function lightTrails(c, t, W, H, { cy = 0.55, colors = ["#2af", "#c4f"], count = 7, amp = 0.09, thick = 1, glow = 1, seed = 9, speed = 0.35, span = [-0.1, 1.1], tilt = -0.12, alpha = 0.9 } = {}) {
  const r = rng(seed); c.save(); c.globalCompositeOperation = "lighter"; c.lineCap = "round";
  for (let i = 0; i < count; i++) {
    const col = colors[i % colors.length], off = (i - count / 2) * 0.018 + (r() - 0.5) * 0.02, ph = r() * TAU, fr = 1.2 + r() * 1.2, am = amp * (0.6 + r() * 0.8), sp = speed * (0.6 + r() * 0.8), a = alpha * (0.35 + r() * 0.65);
    const pts = []; const N = 60;
    for (let k = 0; k <= N; k++) { const u = k / N, x = lerp(span[0], span[1], u) * W, env = Math.sin(Math.PI * clamp(u * 0.92 + 0.04)); const y = (cy + off + tilt * (u - 0.5) + Math.sin(u * fr * Math.PI * 2 + ph + t * sp) * am * (0.4 + env)) * H; pts.push([x, y]); }
    const g = c.createLinearGradient(span[0] * W, 0, span[1] * W, 0); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.2, col); g.addColorStop(0.8, col); g.addColorStop(1, "rgba(0,0,0,0)");
    const path = () => { c.beginPath(); pts.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); };
    c.strokeStyle = g; c.globalAlpha = 0.07 * a * glow; c.lineWidth = W * 0.03 * thick; path(); c.stroke();
    c.globalAlpha = 0.16 * a * glow; c.lineWidth = W * 0.011 * thick; path(); c.stroke();
    c.globalAlpha = 0.9 * a; c.lineWidth = Math.max(1.2, W * 0.0021 * thick); path(); c.stroke();
  }
  c.restore();
}

/** أشعة ضوء مخروطية ناعمة من نقطة (دفء/استوديو) */
export function lightRays(c, W, H, { x = 0.5, y = -0.05, color = "255,225,170", alpha = 0.16, spread = 0.5, reach = 0.9, n = 5, t = 0, seed = 2 } = {}) {
  const r = rng(seed); c.save(); c.globalCompositeOperation = "lighter";
  for (let i = 0; i < n; i++) { const ang = (r() - 0.5) * spread + Math.sin(t * 0.25 + i) * 0.015, wd = 0.04 + r() * 0.07, a = alpha * (0.4 + r() * 0.6) * (0.75 + 0.25 * Math.sin(t * 0.6 + i * 2));
    const ox = x * W, oy = y * H, len = H * reach, g = c.createLinearGradient(ox, oy, ox + Math.sin(ang) * len, oy + Math.cos(ang) * len); g.addColorStop(0, `rgba(${color},${a})`); g.addColorStop(1, `rgba(${color},0)`);
    c.fillStyle = g; c.beginPath(); c.moveTo(ox - W * 0.01, oy); c.lineTo(ox + W * 0.01, oy); c.lineTo(ox + Math.sin(ang + wd) * len, oy + Math.cos(ang + wd) * len); c.lineTo(ox + Math.sin(ang - wd) * len, oy + Math.cos(ang - wd) * len); c.closePath(); c.fill(); }
  c.restore();
}

/** ظل أوراق نخيل متحرك (إسقاط ظل سعف بسيط): أشرطة منحنية داكنة تتأرجح */
export function palmShadow(c, W, H, t, { x = 0.12, y = -0.02, alpha = 0.42, fronds = 9, size = 0.55, seed = 12 } = {}) {
  const r = rng(seed);
  softFill(c, W, H, W * 0.006, (c) => {
  for (let f = 0; f < fronds; f++) { const base = -0.2 + (f / (fronds - 1)) * 1.9, sw = Math.sin(t * 0.5 + f) * 0.025 + Math.sin(t * 0.23 + f * 2) * 0.02, ang = base + sw, L = W * size * (0.7 + r() * 0.5);
    c.save(); c.translate(x * W, y * H); c.rotate(ang); c.fillStyle = `rgba(0,0,0,${alpha * (0.6 + r() * 0.4)})`;
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(L * 0.5, -L * 0.07, L, 0); c.quadraticCurveTo(L * 0.5, L * 0.045, 0, 0); c.fill();
    for (let k = 1; k < 14; k++) { const p = k / 14, bx = L * p, bl = L * 0.2 * (1 - p * 0.55); c.beginPath(); c.moveTo(bx, 0); c.quadraticCurveTo(bx + bl * 0.4, -bl * 0.5, bx + bl * 0.9, -bl); c.lineTo(bx + bl * 0.6, -bl * 0.15); c.closePath(); c.fill(); c.beginPath(); c.moveTo(bx, 0); c.quadraticCurveTo(bx + bl * 0.4, bl * 0.5, bx + bl * 0.9, bl); c.lineTo(bx + bl * 0.6, bl * 0.15); c.closePath(); c.fill(); }
    c.restore(); }
  });
}

/* ---------- نصوص ---------- */
export function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

export function wrapLines(c, text, font, maxW) {
  c.font = font; const words = String(text).split(/\s+/), lines = []; let cur = "";
  for (const w of words) { const t = cur ? cur + " " + w : w; if (c.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur); return lines;
}
/** أكبر حجم يتسع في صندوق (عرض×ارتفاع) بحد أقصى سطرين/ثلاثة */
export function fitBox(c, text, fontFn, box, { max = 200, min = 24, maxLines = 3, lh = 1.1, spacing = 0 } = {}) {
  for (let s = max; s >= min; s -= 2) { c.letterSpacing = spacing * s + "px"; const lines = wrapLines(c, text, fontFn(s), box.w); c.font = fontFn(s); const ok = lines.length <= maxLines && lines.every((l) => c.measureText(l).width <= box.w * 1.002) && lines.length * s * lh <= box.h; if (ok) c.letterSpacing = "0px"; return { size: s, font: fontFn(s), ls: spacing * s, lines, h: lines.length * s * lh, w: Math.max(...lines.map((l) => c.measureText(l).width)) }; }
  const lines = wrapLines(c, text, fontFn(min), box.w); c.font = fontFn(min); return { size: min, lines, h: lines.length * min * lh, w: Math.max(...lines.map((l) => c.measureText(l).width)) };
}

/** يرسم كتلة عنوان بأسلوب من الوصفة. align: left/right/center بالنسبة للشاشة. skew لاستعارة الإيطاليك. */
export function drawHeadline(c, fit, { x, y, align = "left", lang = "en", fill, glow = null, glowBlur = 0.3, shadow = null, skew = 0, lh = 1.1, alpha = 1, rise = 0, stroke = null }) {
  c.save(); c.globalAlpha = clamp(alpha); c.direction = lang === "ar" ? "rtl" : "ltr"; c.textAlign = align; c.textBaseline = "alphabetic";
  const s = fit.size; c.font = fit.font; c.letterSpacing = (fit.ls || 0) + "px"; c.translate(x, y + rise);
  if (skew) c.transform(1, 0, skew, 1, 0, 0);
  const f = typeof fill === "function" ? fill(c, -s, fit.h) : fill;
  if (glow) { c.shadowColor = glow; c.shadowBlur = s * glowBlur; }
  fit.lines.forEach((l, i) => {
    if (shadow) { c.save(); c.shadowColor = "transparent"; c.fillStyle = shadow.color; c.fillText(l, shadow.dx * s, i * s * lh + shadow.dy * s); c.restore(); }
    if (stroke) { c.lineWidth = stroke.w * s; c.strokeStyle = stroke.color; c.lineJoin = "round"; c.strokeText(l, 0, i * s * lh); }
    c.fillStyle = f; c.fillText(l, 0, i * s * lh);
  });
  c.restore();
}

export function vgrad(c, y0, y1, stops) { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, col]) => g.addColorStop(o, col)); return g; }

/* ---------- مؤثرات شاشة ---------- */
export function lensFlare(mk, c, x, y, size, { color = "255,230,180", alpha = 0.5 } = {}) {
  const s = coloredSprite(mk, `rgb(${color})`, 128, [[0, 1], [0.2, 0.5], [1, 0]]);
  c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = alpha; c.drawImage(s, x - size, y - size, size * 2, size * 2);
  c.globalAlpha = alpha * 0.7; c.fillStyle = `rgba(${color},0.9)`; c.fillRect(x - size * 1.6, y - 1, size * 3.2, 2); c.restore();
}

/* =====================  جولة التحسين: طبقات عمق وواقعية  ===================== */
const _sm = new Map();
/** دخان متعدد الطبقات: عمود ناعم + خيوط رفيعة متعرجة تتدفق (تُرسم بنصف الدقة ثم تُمزج بتمويه خفيف) */
export function smokeLayers(mk, c, t, W, H, { x0, y0, height, color = "255,240,220", alpha = 0.22, seed = 3, filaments = 6, plume = true, drift = 0.1, speed = 0.06, width = 1 } = {}) {
  const S = 0.5, w = Math.ceil(W * S), h = Math.ceil(H * S), key = w + "x" + h; let cv = _sm.get(key); if (!cv) { cv = mk(w, h); _sm.set(key, cv); }
  const x = cv.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.globalCompositeOperation = "source-over"; x.scale(S, S);
  if (plume) smoke(mk, x, t, { x0, y0, height, color: "255,255,255", alpha: alpha * 0.9, wisps: 2, seed: seed + 1, puffs: 46, speed: speed * 0.7, scale: 1.7, drift: drift * 0.8 });
  const r = rng(seed); x.lineCap = "round"; x.globalCompositeOperation = "lighter";
  for (let i = 0; i < filaments; i++) {
    const ph = r() * TAU, fr = 1.4 + r() * 2, amp = height * drift * (0.5 + r() * 0.9), sp = 0.35 + r() * 0.5, off = (r() - 0.5) * height * 0.1, hh = height * (0.55 + r() * 0.45), fa = alpha * (0.6 + r() * 0.8), N = 56;
    let px = null, py = null;
    for (let k = 0; k <= N; k++) {
      const s = k / N, wob = Math.sin(s * fr * Math.PI + ph + t * sp) * amp * (0.2 + s * 1.1) + Math.sin(s * fr * 2.9 * Math.PI + ph * 1.7 - t * sp * 1.6) * amp * 0.32 * s;
      const X = x0 + off + wob, Y = y0 - s * hh;
      if (px !== null) { const env = Math.pow(Math.sin(Math.PI * Math.min(1, s * 1.02)), 1.3) * (0.55 + 0.45 * Math.sin(s * 9 - t * speed * 38 + i)); x.strokeStyle = `rgba(255,255,255,${Math.max(0, fa * env * 0.5)})`; x.lineWidth = (1.4 + s * 9) * width * (W / 1080); x.beginPath(); x.moveTo(px, py); x.lineTo(X, Y); x.stroke(); }
      px = X; py = Y;
    }
  }
  x.globalCompositeOperation = "source-in"; x.fillStyle = `rgb(${color})`; x.fillRect(0, 0, W, H);
  softDraw(c, cv, W, H, Math.max(1, W * 0.0035), { comp: "lighter" });
}
/** ضباب جوي أفقي منجرف بطيء قرب الأرضية */
export function hazeBand(mk, c, t, W, H, y, { color = "255,230,200", alpha = 0.07, n = 5, seed = 2, thick = 0.12 } = {}) {
  const r = rng(seed), spr = coloredSprite(mk, `rgb(${color})`, 96, [[0, 0.8], [0.5, 0.3], [1, 0]]); c.save(); c.globalCompositeOperation = "lighter";
  for (let i = 0; i < n; i++) { const wd = W * (0.5 + r() * 0.5), x = ((r() + t * 0.012 * (0.5 + r())) % 1.4 - 0.2) * W, hh = H * thick * (0.7 + r() * 0.6); c.globalAlpha = alpha * (0.6 + r() * 0.6); c.drawImage(spr, x - wd / 2, y - hh / 2, wd, hh); }
  c.restore();
}
/** بوكيه كبير أمامي على الأطراف (عمق ميدان): أقراص ناعمة بحافة أفتح */
export function bokehFG(mk, c, t, W, H, { color = "255,200,120", n = 7, seed = 14, alpha = 0.2, zone = "bottom" } = {}) {
  const r = rng(seed), spr = coloredSprite(mk, `rgb(${color})`, 96, [[0, 0.25], [0.75, 0.4], [0.93, 0.75], [1, 0]]); c.save(); c.globalCompositeOperation = "lighter";
  for (let i = 0; i < n; i++) { const rad = W * (0.04 + r() * 0.07), ex = zone === "sides" ? (r() < 0.5 ? r() * 0.16 : 0.84 + r() * 0.16) : r(), ey = zone === "bottom" ? 0.8 + r() * 0.2 : zone === "top" ? r() * 0.2 : r(), px = (ex + Math.sin(t * 0.2 + i) * 0.01) * W, py = (ey + Math.cos(t * 0.17 + i * 2) * 0.008) * H; c.globalAlpha = alpha * (0.5 + r() * 0.6); c.drawImage(spr, px - rad, py - rad, rad * 2, rad * 2); }
  c.restore();
}
export function speedLines(c, W, H, t, { y0 = 0.2, y1 = 0.8, n = 22, seed = 3, color = "120,200,255", alpha = 0.5, dir = 1 } = {}) {
  const r = rng(seed); c.save(); c.globalCompositeOperation = "lighter"; c.lineCap = "round";
  for (let i = 0; i < n; i++) { const y = lerp(y0, y1, r()) * H, len = W * (0.12 + r() * 0.3), sp = 0.25 + r() * 0.5, x = (((r() + dir * t * sp) % 1.5) + 1.5) % 1.5 * W - len * 0.5, a = alpha * (0.25 + r() * 0.75), g = c.createLinearGradient(x - len / 2, 0, x + len / 2, 0); g.addColorStop(0, `rgba(${color},0)`); g.addColorStop(dir > 0 ? 1 : 0, `rgba(${color},${a})`); g.addColorStop(dir > 0 ? 0 : 1, `rgba(${color},0)`); c.strokeStyle = g; c.lineWidth = Math.max(1, W * (0.001 + r() * 0.002)); c.beginPath(); c.moveTo(x - len / 2, y); c.lineTo(x + len / 2, y); c.stroke(); }
  c.restore();
}
/** عنوان ضخم مفرغ خلف المنتج (عمق تحريري) */
export function ghostTitle(c, text, W, H, { font, x, y, size, color = "255,255,255", alpha = 0.35, lineW = 0.0022, align = "center", lang = "en", dx = 0, fillA = 0.05 } = {}) {
  c.save(); c.direction = lang === "ar" ? "rtl" : "ltr"; c.textAlign = align; c.textBaseline = "middle"; c.font = font(size); c.lineJoin = "round";
  c.fillStyle = `rgba(${color},${fillA})`; c.fillText(text, x + dx, y); c.strokeStyle = `rgba(${color},${alpha})`; c.lineWidth = Math.max(1.5, W * lineW); c.strokeText(text, x + dx, y); c.restore();
}
export function ringsOptical(c, W, H, cx, cy, t, { color = "120,220,255", n = 6, alpha = 0.5 } = {}) {
  c.save(); c.globalCompositeOperation = "lighter"; c.lineWidth = Math.max(1.5, W * 0.0022);
  for (let i = 0; i < n; i++) { const f = (i / n + t * 0.04) % 1, rad = W * (0.12 + f * 0.62), a = alpha * Math.sin(Math.PI * f); c.strokeStyle = `rgba(${color},${a})`; c.beginPath(); c.arc(cx, cy, rad, 0, TAU); c.stroke(); if (i % 2 === 0) { c.strokeStyle = `rgba(${color},${a * 0.5})`; c.setLineDash([W * 0.012, W * 0.02]); c.lineDashOffset = -t * 20 * (i + 1); c.beginPath(); c.arc(cx, cy, rad * 1.06, 0, TAU); c.stroke(); c.setLineDash([]); } }
  c.restore();
}
export function hudBrackets(c, R, t, { color = "120,220,255", alpha = 0.8, pad = 0.04 } = {}) {
  const p = R.w * pad, x0 = R.bx0 - p, x1 = R.bx1 + p, y0 = R.by0 - p, y1 = R.by1 + p, L = Math.min(R.w, R.h) * 0.12; c.save(); c.globalCompositeOperation = "lighter"; c.strokeStyle = `rgba(${color},${alpha})`; c.lineWidth = Math.max(2, R.w * 0.004); c.lineCap = "square";
  for (const [x, y, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) { c.beginPath(); c.moveTo(x + sx * L, y); c.lineTo(x, y); c.lineTo(x, y + sy * L); c.stroke(); }
  const sy = lerp(y0, y1, (t * 0.22) % 1), g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, `rgba(${color},0)`); g.addColorStop(0.5, `rgba(${color},0.55)`); g.addColorStop(1, `rgba(${color},0)`); c.strokeStyle = g; c.lineWidth = Math.max(1.5, R.w * 0.003); c.beginPath(); c.moveTo(x0, sy); c.lineTo(x1, sy); c.stroke(); c.restore();
}
export function sunburst(c, cx, cy, W, H, t, { color = "255,225,160", alpha = 0.12, n = 18, reach = 1.2 } = {}) {
  c.save(); c.globalCompositeOperation = "lighter"; const L = Math.max(W, H) * reach;
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU + t * 0.03, w = (TAU / n) * 0.28, g = c.createRadialGradient(cx, cy, 0, cx, cy, L); g.addColorStop(0, `rgba(${color},${alpha})`); g.addColorStop(1, `rgba(${color},0)`); c.fillStyle = g; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a - w) * L, cy + Math.sin(a - w) * L); c.lineTo(cx + Math.cos(a + w) * L, cy + Math.sin(a + w) * L); c.closePath(); c.fill(); }
  c.restore();
}
export function spotCone(c, x, W, H, { color = "255,235,200", alpha = 0.2, top = 0.08, bot = 0.5, y1 = 0.85 } = {}) {
  softFill(c, W, H, W * 0.01, (c) => {
    const g = c.createLinearGradient(0, 0, 0, H * y1); g.addColorStop(0, `rgba(${color},${alpha})`); g.addColorStop(1, `rgba(${color},0)`); c.fillStyle = g;
    c.beginPath(); c.moveTo(x - W * top / 2, 0); c.lineTo(x + W * top / 2, 0); c.lineTo(x + W * bot / 2, H * y1); c.lineTo(x - W * bot / 2, H * y1); c.closePath(); c.fill();
  }, { comp: "lighter" });
}
/** قاعدة (بوديوم) داكنة لامعة: وجه أمامي بتدرج + سطح علوي بيضاوي. السطح العلوي عند خط قاعدة المنتج. */
export function plinth(c, cx, topY, W, H, { w, color = "#14110e", edge = "255,220,150", depth = 0.2 } = {}) {
  const hw = w / 2, ry = w * depth * 0.5; c.save();
  const g = c.createLinearGradient(cx - hw, 0, cx + hw, 0); g.addColorStop(0, "#050403"); g.addColorStop(0.28, color); g.addColorStop(0.55, "#2a231b"); g.addColorStop(0.8, color); g.addColorStop(1, "#030302"); c.fillStyle = g; c.fillRect(cx - hw, topY, w, H - topY + 4);
  const v = c.createLinearGradient(0, topY, 0, H); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.75)"); c.fillStyle = v; c.fillRect(cx - hw, topY, w, H - topY + 4);
  const tg = c.createRadialGradient(cx, topY, 0, cx, topY, hw); tg.addColorStop(0, "#3a3126"); tg.addColorStop(1, "#15110c"); c.fillStyle = tg; c.beginPath(); c.ellipse(cx, topY, hw, ry, 0, 0, TAU); c.fill();
  c.strokeStyle = `rgba(${edge},0.55)`; c.lineWidth = Math.max(1.5, W * 0.0022); c.beginPath(); c.ellipse(cx, topY, hw, ry, 0, 0, TAU); c.stroke(); c.restore();
}
export function drape(mk, W, H, { hue = 350, seed = 3 } = {}) {
  const c = mk(W, H), x = c.getContext("2d"), r = rng(seed), f1 = 7 + r() * 3, f2 = 17 + r() * 5, ph = r() * TAU;
  for (let i = 0; i < W; i += 3) { const v = 0.5 + 0.5 * Math.sin(i / W * f1 * TAU / 2 + ph) * 0.7 + 0.3 * Math.sin(i / W * f2 + ph * 2), l = 0.03 + v * 0.1; x.fillStyle = hsl(hue, 0.55, l); x.fillRect(i, 0, 3, H); }
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "rgba(0,0,0,0.65)"); g.addColorStop(0.45, "rgba(0,0,0,0.05)"); g.addColorStop(1, "rgba(0,0,0,0.6)"); x.fillStyle = g; x.fillRect(0, 0, W, H); return c;
}
export function fairyLights(mk, c, t, W, H, { color = "255,214,150", rows = 3, per = 9, seed = 5, alpha = 0.7, y0 = 0.04 } = {}) {
  const r = rng(seed), spr = coloredSprite(mk, `rgb(${color})`, 64, [[0, 1], [0.3, 0.55], [1, 0]]); c.save(); c.globalCompositeOperation = "lighter";
  for (let row = 0; row < rows; row++) for (let i = 0; i < per; i++) { const u = (i + r() * 0.6) / per, x = u * W * 1.1 - W * 0.05, sag = Math.sin(u * Math.PI) * H * 0.04, y = (y0 + row * 0.055) * H + sag + r() * H * 0.01, rad = W * (0.01 + r() * 0.018) * (1 + row * 0.5), a = alpha * (0.55 + 0.45 * Math.sin(t * (1 + r()) + i * 2 + row)); c.globalAlpha = Math.max(0, a); c.drawImage(spr, x - rad * 2, y - rad * 2, rad * 4, rad * 4); }
  c.restore();
}
export function floorStreaks(mk, c, W, H, floorY, t, { colors = ["80,170,255", "200,90,255"], n = 6, seed = 6, alpha = 0.22 } = {}) {
  const r = rng(seed);
  softFill(c, W, H, W * 0.008, (c) => {
  for (let i = 0; i < n; i++) { const x = r() * W, w = W * (0.02 + r() * 0.05), g = c.createLinearGradient(0, floorY, 0, H); g.addColorStop(0, `rgba(${colors[i % colors.length]},${alpha * (0.6 + 0.4 * Math.sin(t * 0.8 + i))})`); g.addColorStop(1, `rgba(${colors[i % colors.length]},0)`); c.fillStyle = g; c.fillRect(x - w / 2, floorY, w, H - floorY); }
  }, { comp: "lighter" });
}

/** تلامس المنتج مع السطح: انسداد محيطي ضيق تحت القاعدة + حافة ظل داكنة رفيعة (قاعدة عامة لكل الاتجاهات) */
export function contactAO(c, P, R, { strength = 0.8, spread = 1 } = {}) {
  const bw = R.w * P.base.w, bcx = R.x + R.w * P.base.cx, y = R.baseY;
  c.save(); c.translate(0, y); c.scale(1, 0.07); c.translate(0, -y);
  let g = c.createRadialGradient(bcx, y, 0, bcx, y, bw * 0.56 * spread); g.addColorStop(0, `rgba(0,0,0,${0.95 * strength})`); g.addColorStop(0.6, `rgba(0,0,0,${0.5 * strength})`); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(bcx - bw, y - bw, bw * 2, bw * 2); c.restore();
  c.save(); c.translate(0, y); c.scale(1, 0.035); c.translate(0, -y); g = c.createRadialGradient(bcx, y, 0, bcx, y, bw * 0.4); g.addColorStop(0, `rgba(0,0,0,${strength})`); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(bcx - bw, y - bw, bw * 2, bw * 2); c.restore();
}

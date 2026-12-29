/*
 * الوصفات (Creative Recipes) — جولة التحسين.
 * كل وصفة: 3 نسخ تكوين مختلفة فعلاً (variant 0..2) × طبيعة المنتج (nature: shoe/optical/bottle/bowl…) تغيّر الألوان والتأثيرات.
 * لا صور خلفية ولا أصول خارجية. الحقائق: لا ميزات/أسعار/ادعاءات — النص = اسم التاجر + سطر مكتوب على المنتج + دعوة.
 */
import { texturedFloor, texturedPlinth } from "./library-core.js";
import { clamp, lerp, ease, rng, hsl, TAU, blurred, wallAndFloor, latticeWindow, woodSurface, perspectiveGrid, buildReflection, drawReflection, drawGroundShadow, buildRim, drawRim, glint, backGlow, smokeLayers, hazeBand, bokehFG, speedLines, ghostTitle, ringsOptical, hudBrackets, sunburst, spotCone, plinth, drape, fairyLights, floorStreaks, particles, lightTrails, lightRays, palmShadow, fitBox, drawHeadline, rr, vgrad, coloredSprite } from "./fx.js";

const F = {
  ruqaa: '"ZRuqaa","ZahlaArabicBold",serif', rakkas: '"ZRakkas","ZahlaArabicBold",sans-serif', messiri: '"ZMessiri","ZahlaArabicBold",serif', kufi: '"ZKufi","ZahlaArabicBold",sans-serif', cairo: '"ZCairo","ZahlaArabicBold",sans-serif', bebas: '"ZBebas","ZahlaEnglishBold",sans-serif', anton: '"ZAnton","ZahlaEnglishBold",sans-serif', playfair: '"ZPlayfair","ZahlaCormorant",serif',
  serifEnI: '"ZahlaCormorantI","ZahlaCinzel",serif', serifEn: '"ZahlaCormorant","ZahlaCinzel",serif', cinzel: '"ZahlaCinzel",serif', serifAr: '"ZahlaAmiri","ZahlaArabicBold",serif', arBold: '"ZahlaArabicBold","ZahlaTajawal",sans-serif',
  techEn: '"ZahlaMontserrat","ZahlaEnglishBold",sans-serif', orbitron: '"ZahlaOrbitron","ZahlaMontserrat",sans-serif', techAr: '"ZahlaTajawal","ZahlaArabicBold",sans-serif',
  foodEn: '"ZahlaArchivo","ZahlaEnglishBold",sans-serif', foodAr: '"ZLalezar","ZahlaTajawal","ZahlaArabicBold",sans-serif',
  ui: '"ZahlaMontserrat","ZahlaTajawalMd","ZahlaArabicBold",sans-serif', uiAr: '"ZahlaTajawalMd","ZahlaArabicBold",sans-serif',
};
function hsl2rgb(h, s, l) { h = ((h % 360) + 360) % 360; const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)]; }
const rgbs = (h, s, l) => hsl2rgb(h, s, l).join(",");
function staticLayer(mk, W, H, fn, margin = 0.07) { const mw = Math.round(W * margin), mh = Math.round(H * margin), c = mk(W + mw * 2, H + mh * 2), x = c.getContext("2d"); x.translate(mw, mh); fn(x); return { draw: (c0) => c0.drawImage(c, -mw, -mh) }; }
const textRect = (ctx) => { const { L, W, H, fit } = ctx, x = L.text.x * W, tx = L.text.align === "center" ? x - fit.w / 2 : L.text.align === "left" ? x : x - fit.w; return { x0: tx, x1: tx + fit.w, y0: L.text.y * H - fit.size, y1: L.text.y * H - fit.size + fit.h + fit.size * (ctx.sub ? 1.95 : 0.75) }; };
const LAY = (id, side, pref, prod, text, cta) => ({ id, side, pref, prod, text, cta });
const T = (x, y, w, h, align) => ({ x, y, w, h, align });

/* ---------- نص: عنوان + سطر وصفي + زخرفة ---------- */
function drawTitleBlock(c, st, ctx, spec) {
  const { L, W, H, fit, lang, sub } = ctx, k = st.titleK || 1, x = L.text.x * W, y = L.text.y * H, s = fit.size, lh = spec.lh || 1.1;
  const tm = st.tm || { t: "rise", s: "rise" }, p = clamp(st.textA), pt = ease.out(p), ps = ease.out(clamp((p - 0.38) / 0.62)), al = L.text.align, dir = al === "right" ? 1 : al === "left" ? -1 : (lang === "ar" ? 1 : -1), T = st.t || 0;
  const idleT = p >= 0.999 ? Math.sin(T * 0.9) * H * 0.0016 : 0, idleS = p >= 0.999 ? Math.sin(T * 1.35 + 1.2) * H * 0.0022 : 0; // حركة هادئة مستقلة لكلٍّ من العنوان والوصف
  const back = (v) => { const q = v - 1; return 1 + 2.4 * q * q * q + 1.4 * q * q; };
  c.save(); c.translate(x, y); c.scale(k, k); c.translate(-x, -y);
  // ---- العنوان ----
  c.save(); let rise = (1 - pt) * s * 0.35, a = pt;
  if (tm.t === "slide") { c.translate(dir * (1 - pt) * W * 0.14, 0); rise = 0; }
  else if (tm.t === "pop") { const z = 0.78 + 0.22 * back(p); c.translate(x, y); c.scale(z, z); c.translate(-x, -y); rise = 0; a = clamp(p * 2.2); }
  else if (tm.t === "drop") rise = -(1 - pt) * s * 0.6;
  else if (tm.t === "wipe") { const bw = fit.w * 1.06, bx = al === "center" ? x - bw / 2 : al === "left" ? x - s * 0.1 : x - bw + s * 0.1; c.beginPath(); const ww = bw * ease.inOut(p); if (al === "right") c.rect(bx + bw - ww, y - s * 1.4, ww, fit.h + s * 2.6); else c.rect(bx, y - s * 1.4, ww, fit.h + s * 2.6); c.clip(); rise = 0; a = clamp(p * 3); }
  c.translate(0, idleT);
  drawHeadline(c, fit, { x, y, align: al, lang, fill: spec.fill, glow: spec.glow, glowBlur: spec.glowBlur ?? 0.3, shadow: spec.shadow, skew: spec.skew || 0, lh, alpha: a, rise, stroke: spec.stroke });
  const lastY = y + (fit.lines.length - 1) * s * lh + rise;
  if (spec.ornament) spec.ornament(c, { x, y: lastY + s * (spec.ornDy ?? 0.28), a, L, W, H, s, fit });
  c.restore();
  // ---- الوصف: حركته وتوقيته مستقلان (يتأخر عن العنوان ويدخل بأسلوب مختلف) ----
  if (sub && ps > 0.001) { const ss = Math.round(s * (spec.subScale || 0.36)), lastY0 = y + (fit.lines.length - 1) * s * lh; let dx = 0, dy = (1 - ps) * ss * 0.9;
    if (tm.s === "slide") { dx = -dir * (1 - ps) * W * 0.08; dy = 0; } else if (tm.s === "fade") dy = 0;
    c.save(); c.translate(dx, dy + idleS); c.globalAlpha = ps * 0.92; c.direction = lang === "ar" ? "rtl" : "ltr"; c.textAlign = al; c.textBaseline = "alphabetic"; c.font = spec.subFont(lang)(ss); c.letterSpacing = (spec.subSpacing && lang !== "ar" ? ss * spec.subSpacing * (tm.s === "fade" ? 1 + (1 - ps) * 0.6 : 1) : 0) + "px"; c.fillStyle = spec.subFill; if (spec.glow) { c.shadowColor = spec.glow; c.shadowBlur = ss * 0.5; } c.transform(1, 0, spec.skew || 0, 1, 0, 0); c.fillText(sub, x, lastY0 + s * (spec.subDy ?? 0.95)); c.restore(); }
  c.restore();
}

/* ---------- أزرار الدعوة: 8 أنماط ---------- */
function ctaDraw(c, st, ctx, style, col) {
  const { L, W, H, cta, lang } = ctx, s = Math.round(W * (ctx.kind === "land" ? 0.025 : ctx.kind === "tall" ? 0.046 : 0.038)), a = ease.out(clamp(st.ctaA)), k = 1 + (st.pulse || 0) * 0.03;
  c.save(); c.direction = lang === "ar" ? "rtl" : "ltr"; c.font = `700 ${s}px ${lang === "ar" ? F.uiAr : F.ui}`; c.letterSpacing = (style === "lines" && lang !== "ar" ? s * 0.12 : 0) + "px";
  const label = (style === "lines" || style === "brackets") && lang !== "ar" ? cta.toUpperCase() : cta, tw = c.measureText(label).width, pw = tw + s * 2.8, ph = s * 2.15, glow = col.glow || col.a;
  c.globalAlpha = a; c.translate((L.cta?.x ?? 0.5) * W, (L.cta?.y ?? 0.92) * H + (1 - a) * s); c.scale(k, k); c.textAlign = "center"; c.textBaseline = "middle";
  const grad = () => { const g = c.createLinearGradient(-pw / 2, 0, pw / 2, 0); g.addColorStop(0, `rgb(${col.a})`); g.addColorStop(1, `rgb(${col.b || col.a})`); return g; };
  const sh = (b) => { c.shadowColor = `rgba(${glow},${0.3 + (st.pulse || 0) * 0.3})`; c.shadowBlur = s * b; };
  const arrow = lang === "ar" ? "←" : "→";
  switch (style) {
    case "outline": sh(0.9); c.fillStyle = "rgba(12,9,6,0.78)"; rr(c, -pw / 2, -ph / 2, pw, ph, ph / 2); c.fill(); c.shadowBlur = 0; c.strokeStyle = `rgb(${col.a})`; c.lineWidth = Math.max(2, W * 0.002); rr(c, -pw / 2, -ph / 2, pw, ph, ph / 2); c.stroke(); c.fillStyle = `rgb(${col.a})`; c.fillText(label, 0, s * 0.05); break;
    case "lines": { const lw = Math.min(W * 0.11, tw * 0.6); c.strokeStyle = `rgba(${col.a},0.85)`; c.lineWidth = Math.max(1.5, W * 0.0018); for (const sd of [-1, 1]) { c.beginPath(); c.moveTo(sd * (tw / 2 + s * 0.9), 0); c.lineTo(sd * (tw / 2 + s * 0.9 + lw), 0); c.stroke(); } sh(0.5); c.fillStyle = `rgb(${col.a})`; c.fillText(label, 0, 0); break; }
    case "tag": { sh(0.8); c.fillStyle = grad(); const n = ph * 0.3; c.beginPath(); c.moveTo(-pw / 2 + n, -ph / 2); c.lineTo(pw / 2, -ph / 2); c.lineTo(pw / 2, ph / 2 - n); c.lineTo(pw / 2 - n, ph / 2); c.lineTo(-pw / 2, ph / 2); c.lineTo(-pw / 2, -ph / 2 + n); c.closePath(); c.fill(); c.shadowBlur = 0; c.fillStyle = col.text; c.fillText(label, 0, s * 0.05); break; }
    case "skew": { sh(1.1); c.fillStyle = grad(); const sk = ph * 0.45; c.beginPath(); c.moveTo(-pw / 2 + sk, -ph / 2); c.lineTo(pw / 2, -ph / 2); c.lineTo(pw / 2 - sk, ph / 2); c.lineTo(-pw / 2, ph / 2); c.closePath(); c.fill(); c.shadowBlur = 0; c.fillStyle = col.text; c.fillText(label, 0, s * 0.05); break; }
    case "brackets": { const bw = pw * 1.05, bh = ph * 1.1, L2 = ph * 0.35; sh(0.9); c.strokeStyle = `rgb(${col.a})`; c.lineWidth = Math.max(2.5, W * 0.0028); for (const [x, y, sx, sy] of [[-bw / 2, -bh / 2, 1, 1], [bw / 2, -bh / 2, -1, 1], [-bw / 2, bh / 2, 1, -1], [bw / 2, bh / 2, -1, -1]]) { c.beginPath(); c.moveTo(x + sx * L2, y); c.lineTo(x, y); c.lineTo(x, y + sy * L2); c.stroke(); } c.fillStyle = "#fff"; c.fillText(label, 0, s * 0.05); break; }
    case "ribbon": { sh(0.7); c.fillStyle = grad(); const nt = ph * 0.42; c.beginPath(); c.moveTo(-pw / 2 - nt, -ph / 2); c.lineTo(pw / 2 + nt, -ph / 2); c.lineTo(pw / 2 + nt * 0.2, 0); c.lineTo(pw / 2 + nt, ph / 2); c.lineTo(-pw / 2 - nt, ph / 2); c.lineTo(-pw / 2 - nt * 0.2, 0); c.closePath(); c.fill(); c.shadowBlur = 0; c.fillStyle = col.text; c.fillText(label, 0, s * 0.05); break; }
    case "circle": { const r = ph * 0.62, gx = lang === "ar" ? tw / 2 + s * 0.9 : -(tw / 2 + s * 0.9); sh(1); c.fillStyle = grad(); c.beginPath(); c.arc(gx, 0, r, 0, TAU); c.fill(); c.shadowBlur = 0; c.fillStyle = col.text; c.font = `700 ${s * 1.1}px ${F.ui}`; c.fillText(arrow, gx, s * 0.05); c.font = `700 ${s}px ${lang === "ar" ? F.uiAr : F.ui}`; c.fillStyle = col.light || "#fff"; c.fillText(label, (lang === "ar" ? -1 : 1) * r * 0.55, s * 0.05); break; }
    default: sh(1); c.fillStyle = grad(); rr(c, -pw / 2, -ph / 2, pw, ph, ph / 2); c.fill(); c.shadowBlur = 0; c.fillStyle = col.text; c.fillText(label, 0, s * 0.05);
  }
  c.restore();
}

/* ---------- لقطة الماكرو من بكسلات المنتج ---------- */
function macroPanel(c, st, ctx, D, spec) {
  const { P, W, H, kind } = ctx, u = st.u ?? 0, side = Math.min(W * (spec.wFrac ?? 0.82), H * (spec.hFrac ?? 0.5)), x0 = (W - side) / 2 + (spec.dx || 0) * W, y0 = H * (kind === "land" ? 0.14 : kind === "tall" ? 0.27 : (spec.top ?? 0.2)), zoom = lerp(1.0, 1.16, ease.inOut(u));
  c.save(); spec.clip(c, x0, y0, side); const cw = D.w / zoom, chh = D.h / zoom; c.fillStyle = spec.panelBg || "#000"; c.fillRect(x0, y0, side, side);
  c.drawImage(P.img, D.x + (D.w - cw) / 2, D.y + (D.h - chh) / 2, cw, chh, x0, y0, side, side);
  const p = lerp(-0.3, 1.3, ease.inOut(clamp(u * 1.1))), g = c.createLinearGradient(x0, 0, x0 + side, 0); g.addColorStop(clamp(p - 0.12), `rgba(${spec.sweep},0)`); g.addColorStop(clamp(p), `rgba(${spec.sweep},0.22)`); g.addColorStop(clamp(p + 0.12), `rgba(${spec.sweep},0)`);
  c.globalCompositeOperation = "lighter"; c.fillStyle = g; c.fillRect(x0, y0, side, side); c.globalCompositeOperation = "source-over";
  const ev = c.createLinearGradient(0, y0, 0, y0 + side); ev.addColorStop(0, "rgba(0,0,0,0.22)"); ev.addColorStop(0.3, "rgba(0,0,0,0)"); ev.addColorStop(1, "rgba(0,0,0,0.3)"); c.fillStyle = ev; c.fillRect(x0, y0, side, side); c.restore();
  spec.frame(c, x0, y0, side, st);
  if (ctx.detailLabel) { const s = Math.round(W * 0.04), a = ease.out(clamp(u * 3)); c.save(); c.globalAlpha = a; c.direction = ctx.lang === "ar" ? "rtl" : "ltr"; c.font = `700 ${s}px ${ctx.lang === "ar" ? F.uiAr : F.ui}`; c.fillStyle = spec.label; c.textAlign = "center"; if (spec.labelGlow) { c.shadowColor = spec.labelGlow; c.shadowBlur = s * 0.6; } c.fillText(ctx.detailLabel, x0 + side / 2, y0 + side + H * (kind === "land" ? 0.18 : 0.1)); c.restore(); }
}
const dipTransition = (rgb, peak = 0.55) => (c, k, ctx) => { const a = Math.sin(clamp(k) * Math.PI); c.fillStyle = `rgba(${rgb},${peak * a * a})`; c.fillRect(0, 0, ctx.W, ctx.H); c.fillStyle = `rgba(0,0,0,${0.6 * a})`; c.fillRect(0, 0, ctx.W, ctx.H); };

/* حركات الكاميرا القابلة لإعادة الاستخدام: كل دالة (u, ctx) → حالة كاميرا */
const camP = {
  push: (z0, z1) => (u) => ({ zoom: lerp(z0, z1, ease.inOut(u)) }),
  pushDy: (z0, z1, dy) => (u, ctx) => ({ zoom: lerp(z0, z1, ease.out(u)), dy: lerp(ctx.H * dy, 0, u) }),
  truck: (z, dx0, dx1) => (u, ctx) => ({ zoom: z, dx: lerp(dx0, dx1, ease.inOut(u)) * ctx.W }),
  orbit: (z0, z1, roll) => (u) => ({ zoom: lerp(z0, z1, ease.inOut(u)), roll: Math.sin(u * Math.PI) * roll, dx: Math.sin(u * Math.PI * 2) * 12 }),
  focus: (which, z0, z1, k = 0.8) => (u, ctx) => { const f = ctx[which], e = ease.inOut(u); return { zoom: lerp(z0, z1, e), fx: f[0], fy: f[1], cx: lerp(f[0], ctx.W / 2, k * Math.min(1, e * 1.2)), cy: lerp(f[1], ctx.H / 2, k * Math.min(1, e * 1.2)) }; },
  // --- حركات المخرج الفني: بلا تكرار «تقريب/تبعيد» كحركة رئيسية ---
  rise: (z0, z1) => (u, ctx) => ({ zoom: lerp(z0, z1 + 0.04, ease.out(u)), dy: lerp(ctx.H * 0.09, -ctx.H * 0.02, ease.inOut(u)) }),
  pullback: (z0, z1) => (u) => ({ zoom: lerp(z0, z1, ease.out(u)) }),
  drift: (z, dx0, dx1) => (u, ctx) => ({ zoom: z + 0.05, dx: lerp(dx0, dx1, ease.inOut(u)) * ctx.W * 2.2, dy: Math.sin(u * Math.PI) * ctx.H * 0.02 }),
  driftDiag: (z) => (u, ctx) => ({ zoom: z + 0.04, dx: lerp(-0.07, 0.07, ease.inOut(u)) * ctx.W, dy: lerp(0.04, -0.04, ease.inOut(u)) * ctx.H, roll: lerp(-0.03, 0.03, u) }),
  dutch: (z, roll) => (u, ctx) => ({ zoom: z + 0.04, roll: lerp(-roll * 2, roll * 2, ease.inOut(u)), dx: lerp(-0.03, 0.03, u) * ctx.W }),
  whipIn: (z) => (u, ctx) => { const e = ease.expo(Math.min(1, u * 1.6)); return { zoom: z, dx: (1 - e) * ctx.W * 0.22 }; },
  craneDown: (z) => (u, ctx) => ({ zoom: z + 0.03, dy: lerp(-ctx.H * 0.08, ctx.H * 0.01, ease.out(u)) }),
  tiltUp: (z) => (u, ctx) => ({ zoom: z + 0.03, dy: lerp(ctx.H * 0.07, -ctx.H * 0.03, ease.inOut(u)) }),
  arc: (z, a) => (u, ctx) => ({ zoom: z + 0.05, dx: Math.sin(u * Math.PI) * ctx.W * 0.05 * (ctx.lang === "ar" ? -1 : 1), roll: lerp(-a, a, ease.inOut(u)), dy: -Math.sin(u * Math.PI) * ctx.H * 0.012 }),
  swing: (z, a) => (u, ctx) => ({ zoom: z + 0.04, roll: Math.sin(u * Math.PI * 2) * a, dx: Math.sin(u * Math.PI * 2 + 1) * ctx.W * 0.012 }),
  spiral: (z, a) => (u, ctx) => ({ zoom: z + 0.04, roll: lerp(a, -a, ease.inOut(u)), dx: Math.cos(u * Math.PI) * ctx.W * 0.035, dy: Math.sin(u * Math.PI) * ctx.H * 0.02 }),
  handheld: (z) => (u, ctx, T = 0) => ({ zoom: z + 0.05, dx: (Math.sin(T * 1.7) + Math.sin(T * 2.9 + 1)) * ctx.W * 0.004, dy: (Math.sin(T * 2.3 + 2) + Math.sin(T * 3.7)) * ctx.H * 0.003, roll: Math.sin(T * 1.3) * 0.006 }),
  parallax: (z, d) => (u, ctx) => ({ zoom: z + 0.05, dx: lerp(-d, d, ease.inOut(u)) * ctx.W, roll: lerp(0.008, -0.008, u) }),
  tiltDown: (z) => (u, ctx) => ({ zoom: z + 0.03, dy: lerp(-ctx.H * 0.06, ctx.H * 0.03, ease.inOut(u)) }),
  focusPan: (a, b, z) => (u, ctx) => { const e = ease.inOut(u), fa = ctx[a], fb = ctx[b], fx = lerp(fa[0], fb[0], e), fy = lerp(fa[1], fb[1], e); return { zoom: z, fx, fy, cx: lerp(fx, ctx.W / 2, 0.8), cy: lerp(fy, ctx.H / 2, 0.8) }; },
};
const SH = (name, cam, o = {}) => ({ name, cam, type: o.type || "scene", ...o });
const textIn = (a0, a1 = a0 + 0.35) => (u) => ease.out(clamp((u - a0) / (a1 - a0)));

/* =====================================================================
 * 1) عطر فاخر — 3 نسخ: (0) مشربية جانبية (1) بوديوم وإضاءة سبوت (2) ستارة نبيذية قطرية
 * ===================================================================== */
const perfume = {
  id: "perfume", label: "Luxury Perfume", groups: ["perfume", "luxury", "beauty", "fragrance"],
  palette(t, v) {
    const warm = t.hue != null && (t.hue < 75 || t.hue > 330), h = warm ? (t.hue > 330 ? t.hue - 360 : t.hue) : 38, base = Math.max(10, Math.min(52, h < 0 ? 12 : h * 0.5 + 19));
    const ah = v === 1 ? 44 : v === 2 ? 14 : base, sat = v === 1 ? 0.7 : v === 2 ? 0.55 : 0.9;
    return { accentH: ah, accent: rgbs(ah, sat, v === 2 ? 0.66 : 0.58), cream: "255,236,205", light: `hsla(${ah},95%,55%,`, wallTop: hsl(ah, 0.35, 0.05), vignette: v === 1 ? 0.7 : 0.62, c1: rgbs(ah, sat, 0.6) };
  },
  layouts(kind, t, v) {
    if (v === 1) return kind === "tall" ? [LAY("pedestal", 0, 1, { cx: 0.5, baseY: 0.7, maxH: 0.5, maxW: 0.8 }, T(0.5, 0.15, 0.86, 0.14, "center"), { x: 0.5, y: 0.93 })] : kind === "land" ? [LAY("pedestal", 0, 1, { cx: 0.5, baseY: 0.74, maxH: 0.58, maxW: 0.4 }, T(0.5, 0.17, 0.7, 0.14, "center"), { x: 0.5, y: 0.93 })] : [LAY("pedestal", 0, 1, { cx: 0.5, baseY: 0.76, maxH: 0.6, maxW: 0.55 }, T(0.5, 0.12, 0.84, 0.12, "center"), { x: 0.5, y: 0.93 })];
    if (v === 2) return kind === "tall" ? [LAY("drape-low", 0, 1, { cx: 0.5, baseY: 0.72, maxH: 0.5, maxW: 0.86 }, T(0.5, 0.84, 0.86, 0.1, "center"), { x: 0.5, y: 0.955 })] : [LAY("drape-diag", -1, 1, { cx: 0.31, baseY: 0.86, maxH: 0.7, maxW: 0.38 }, T(0.94, 0.3, 0.36, 0.38, "right"), { x: 0.72, y: 0.9 })];
    const side = (cx, tx) => LAY("lattice-side", 1, 1, { cx, baseY: 0.8, maxH: 0.66, maxW: 0.4 }, T(tx, 0.27, 0.45, 0.36, "left"), { x: tx + 0.2, y: 0.92 });
    const top = (by, mh) => LAY("lattice-top", 0, 0, { cx: 0.5, baseY: by, maxH: mh, maxW: 0.7 }, T(0.5, 0.16, 0.84, 0.17, "center"), { x: 0.5, y: 0.93 });
    if (kind === "tall") return [LAY("lattice-top", 0, 1, { cx: 0.5, baseY: 0.8, maxH: 0.6, maxW: 0.84 }, T(0.5, 0.15, 0.86, 0.14, "center"), { x: 0.5, y: 0.92 })];
    if (kind === "land") return [LAY("lattice-side", 1, 1, { cx: 0.7, baseY: 0.84, maxH: 0.74, maxW: 0.3 }, T(0.08, 0.4, 0.38, 0.3, "left"), { x: 0.26, y: 0.82 })];
    return [side(0.69, 0.07), top(0.85, 0.58)];
  },
  titleText: (t, lang, v) => (v === 1 && lang !== "ar" ? t.toUpperCase() : t),
  titleFont: (lang, v) => (s) => (lang === "ar" ? (v === 2 ? `700 ${s}px ${F.arBold}` : `700 ${s}px ${F.serifAr}`) : v === 1 ? `700 ${s}px ${F.cinzel}` : v === 2 ? `600 ${s}px ${F.serifEn}` : `italic 700 ${s}px ${F.serifEnI}`),
  fitTitle(c, title, lang, box, W, v = 0) { return fitBox(c, this.titleText(title, lang, v), this.titleFont(lang, v), box, { max: W * (v === 1 ? 0.1 : 0.16), min: W * 0.045, maxLines: v === 1 ? 2 : 3, lh: 1.08, spacing: lang !== "ar" && (v === 1 || v === 2) ? 0.06 : 0 }); },
  textBox: textRect, textLum: 0.9,
  layers(ctx) {
    const { mk, W, H, P, R, pal, L, floorY, variant: v } = ctx, sideP = L.side || 0, lightDir = -(sideP || 1);
    const refl = buildReflection(mk, P, { depth: v === 1 ? 0.3 : 0.42, strength: v === 1 ? 0.45 : 0.5, blur: 1.4 });
    const wx = L.side ? (L.mirrored ? W * 0.82 : W * 0.2) : W * 0.5;
    const bg = staticLayer(mk, W, H, (x) => {
      if (v === 0) {
        wallAndFloor(x, W, H, { floorY, wall: [pal.wallTop, `hsl(${pal.accentH},30%,7%)`], glowAt: [R.x / W + R.w / W * 0.5, 0.42], glowColor: `${pal.light}0.28)`, glowR: 0.85, floor: ["#1c1713", "#050404"], floorSheen: 0.22 });
        const lat = latticeWindow(mk, W, H, { x0: wx - W * 0.3, y0: -H * 0.05, w: W * 0.6, h: H * 0.7 }, { cell: W * 0.075, line: 0.09, light: `hsla(${pal.accentH},90%,58%,0.75)`, dark: "rgba(24,9,2,0.8)", fade: 0.42 });
        x.save(); x.globalAlpha = L.side ? 0.78 : 0.5; x.drawImage(lat, 0, 0); x.restore();
      } else if (v === 1) {
        wallAndFloor(x, W, H, { floorY: H * 2, wall: ["#050506", "#0d0b09"], glowAt: [0.5, 0.45], glowColor: "rgba(255,226,170,0.2)", glowR: 0.7, floor: ["#000", "#000"] });
        const gl = x.createRadialGradient(W / 2, R.y + R.h * 0.5, 0, W / 2, R.y + R.h * 0.5, W * 0.55); gl.addColorStop(0, "rgba(255,222,160,0.2)"); gl.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = gl; x.fillRect(0, 0, W, H);
        if (ctx.lib) { const fy = R.baseY + H * 0.045; x.drawImage(texturedFloor(mk, W, H, fy, ctx.lib.pick("marble", ["marble-white"]), { lightX: W / 2, tint: "rgb(235,215,185)", scale: 1.1 }), 0, 0); }
      } else {
        x.drawImage(drape(mk, W, H, { hue: 348, seed: 7 }), 0, 0);
        const gl = x.createRadialGradient(R.x + R.w * 0.5, R.y + R.h * 0.4, 0, R.x + R.w * 0.5, R.y + R.h * 0.4, W * 0.7); gl.addColorStop(0, "rgba(255,150,120,0.32)"); gl.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = gl; x.fillRect(0, 0, W, H);
        const fl = x.createLinearGradient(0, floorY, 0, H); fl.addColorStop(0, "#1b0d0e"); fl.addColorStop(1, "#050203"); x.fillStyle = fl; x.fillRect(0, floorY, W, H - floorY);
        const hl = x.createLinearGradient(0, 0, W, 0); hl.addColorStop(0, "rgba(255,190,150,0)"); hl.addColorStop(0.5, "rgba(255,190,150,0.25)"); hl.addColorStop(1, "rgba(255,190,150,0)"); x.fillStyle = hl; x.fillRect(0, floorY - 1, W, 2);
      }
      const r = rng(21); for (let i = 0; i < 14; i++) { const px = r() * W, py = r() * floorY * 0.9, rad = W * (0.012 + r() * 0.03); x.fillStyle = `hsla(${pal.accentH},90%,60%,${0.04 + r() * 0.09})`; x.beginPath(); x.arc(px, py, rad, 0, TAU); x.fill(); }
    });
    const smokeX = v === 1 ? R.x + R.w * 0.2 : R.x + R.w * (sideP >= 0 ? 0.82 : 0.18);
    return [
      { id: "bg", depth: 0.35, tags: ["bg"], draw: (c, st) => { c.globalAlpha = 0.25 + 0.75 * st.light; bg.draw(c); c.globalAlpha = 1; } },
      { id: "burst", depth: 0.4, tags: ["bg"], when: () => v === 1, draw: (c, st) => { sunburst(c, W / 2, R.y + R.h * 0.4, W, H, st.t, { color: pal.cream, alpha: 0.075 * st.light, n: 16 }); spotCone(c, W / 2, W, H, { color: pal.cream, alpha: 0.2 * st.light, top: 0.1, bot: 0.55, y1: R.baseY / H }); } },
      { id: "rays", depth: 0.45, when: () => v !== 1, draw: (c, st) => lightRays(c, W, H, { x: v === 2 ? 0.2 : wx / W, y: -0.05, color: pal.accent, alpha: 0.07 * st.light, spread: 0.7, reach: 0.95, n: 4, t: st.t, seed: 4 }) },
      { id: "smoke-back", depth: 0.65, tags: ["bg"], draw: (c, st) => smokeLayers(mk, c, st.t, W, H, { x0: smokeX, y0: floorY - H * 0.03, height: H * 0.72, color: pal.cream, alpha: 0.34 * st.light, seed: 8 + v, filaments: 7, drift: 0.09 }) },
      { id: "plinth", depth: 1, when: () => v === 1, draw: (c) => { if (ctx.lib) { const K = (ctx.cache ||= {}); K.pl ||= texturedPlinth(mk, W, H, R.x + R.w * 0.5, R.baseY, Math.max(R.w * 1.9, W * 0.5), ctx.lib.pick("marble", ["marble-white"]), { h: H * 0.045 }); c.drawImage(K.pl, 0, 0); } else plinth(c, R.x + R.w * 0.5, R.baseY, W, H, { w: Math.max(R.w * 1.9, W * 0.5), edge: pal.accent }); } },
      { id: "floor", depth: 1, draw: (c, st) => { drawReflection(c, refl, P, R, (v === 1 ? 0.7 : 0.9) * clamp(st.reveal * 1.2 * st.light)); drawGroundShadow(mk, c, P, R, { lightDir, k: 0.16, len: 0.5, strength: 0.85 }); } },
      { id: "product", depth: 1 },
      { id: "smoke-front", depth: 1.2, draw: (c, st) => smokeLayers(mk, c, st.t, W, H, { x0: v === 2 ? W * 0.12 : W * (sideP >= 0 ? 0.92 : 0.08), y0: H * 1.0, height: H * 0.42, color: pal.cream, alpha: 0.075 * st.light, seed: 31 + v, filaments: 3, plume: false, drift: 0.12, width: 1.6 }) },
      { id: "haze", depth: 1.1, draw: (c, st) => hazeBand(mk, c, st.t, W, H, floorY + H * 0.01, { color: pal.cream, alpha: 0.045 * st.light, n: 5, seed: 3 }) },
      { id: "dust", depth: 1.25, draw: (c, st) => particles(mk, c, st.t, W, H, { n: v === 1 ? 70 : 46, seed: 6, color: pal.accent, rise: 0.012, sway: 0.015, size: [0.7, 2.4], alpha: [0.1, 0.6], bokeh: 0.12, area: [0, 0, 1, 0.92] }) },
      { id: "bokeh-fg", depth: 1.5, draw: (c, st) => bokehFG(mk, c, st.t, W, H, { color: pal.accent, n: 6, alpha: 0.12 * st.light, zone: v === 2 ? "bottom" : "sides", seed: 14 + v }) },
      { id: "sweepwash", depth: 0.6, draw: (c, st) => { if (st.sweep < 0 || st.sweep > 1) return; const p = lerp(-0.2, 1.2, st.sweep), g = c.createLinearGradient((p - 0.15) * W, 0, (p + 0.15) * W, H * 0.3); g.addColorStop(0, "rgba(255,200,110,0)"); g.addColorStop(0.5, `rgba(${pal.accent},${0.1 * Math.sin(Math.PI * st.sweep)})`); g.addColorStop(1, "rgba(255,200,110,0)"); c.save(); c.globalCompositeOperation = "lighter"; c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore(); } },
    ];
  },
  onProduct(c, st, ctx) {
    const { mk, P, R, pal } = ctx, K = (ctx.cache ||= {}); if (!K.rim) K.rim = buildRim(mk, P, R, { color: pal.accent, side: (ctx.L.side || 1) >= 0 ? 1 : -1, width: 0.011 });
    drawRim(c, K.rim, R, 0.42 * st.light); glint(mk, c, P, R, st.sweep, { color: "255,236,205", width: 0.055, strength: 0.3, lum: ctx.traits.lum, cap: 0.3 });
  },
  drawText(c, st, ctx) {
    const { pal, variant: v } = ctx, gold = (cc, y0, h) => vgrad(cc, y0, y0 + h * 1.2, v === 2 ? [[0, "#fff1ea"], [0.5, "#f1b9a0"], [1, "#b56a58"]] : [[0, "#fff7da"], [0.45, "#f0cd85"], [1, "#b8893a"]]);
    drawTitleBlock(c, st, ctx, {
      fill: gold, glow: `rgba(${pal.accent},0.45)`, glowBlur: 0.28, lh: v === 1 ? 1.15 : 1.08, ornDy: v === 1 ? 0.35 : 0.5,
      subFont: (lang) => (s) => (lang === "ar" ? `700 ${s}px ${F.serifAr}` : v === 1 ? `600 ${s}px ${F.cinzel}` : `italic 600 ${s}px ${F.serifEnI}`), subFill: "rgba(255,236,205,0.95)", subScale: v === 1 ? 0.3 : 0.34, subDy: v === 1 ? 1.2 : 1.35, subSpacing: v === 1 ? 0.18 : 0,
      ornament: (cc, o) => { const w = Math.min(o.s * 3.2, o.W * 0.2), dir = o.L.text.align === "center" ? 0 : o.L.text.align === "left" ? 1 : -1, x0 = o.L.text.align === "center" ? o.x - w : o.x, x1 = o.L.text.align === "center" ? o.x + w : o.x + dir * w * 2; cc.save(); cc.globalAlpha = o.a; cc.strokeStyle = `rgba(${pal.accent},0.85)`; cc.lineWidth = Math.max(1.5, o.W * 0.0018); cc.beginPath(); cc.moveTo(x0, o.y); cc.lineTo(x1, o.y); cc.stroke(); const mx = (x0 + x1) / 2; cc.fillStyle = `rgb(${pal.accent})`; cc.translate(mx, o.y); cc.rotate(Math.PI / 4); cc.fillRect(-o.s * 0.06, -o.s * 0.06, o.s * 0.12, o.s * 0.12); cc.restore(); },
    });
  },
  drawCta(c, st, ctx) { const { pal, variant: v } = ctx; ctaDraw(c, st, ctx, ["outline", "lines", "tag"][v], { a: pal.accent, b: v === 2 ? "181,106,88" : pal.accent, text: "#241608", glow: pal.accent }); },
  drawDetail(c, st, ctx, D) {
    const { pal, variant: v } = ctx;
    macroPanel(c, st, ctx, D, { sweep: "255,236,205", label: `rgb(${pal.accent})`, labelGlow: `rgba(${pal.accent},0.5)`, clip: (cc, x0, y0, s) => { if (v === 1) { cc.beginPath(); cc.ellipse(x0 + s / 2, y0 + s / 2, s / 2, s / 2, 0, 0, TAU); } else rr(cc, x0, y0, s, s, s * (v === 2 ? 0.5 : 0.02)); cc.clip(); },
      frame: (cc, x0, y0, s) => { cc.strokeStyle = `rgba(${pal.accent},0.95)`; cc.lineWidth = Math.max(2, ctx.W * 0.0025); const m = (g) => { if (v === 1) { cc.beginPath(); cc.ellipse(x0 + s / 2, y0 + s / 2, s / 2 + g, s / 2 + g, 0, 0, TAU); } else rr(cc, x0 - g, y0 - g, s + g * 2, s + g * 2, s * (v === 2 ? 0.5 : 0.02) + g); }; m(0); cc.stroke(); cc.strokeStyle = `rgba(${pal.accent},0.35)`; m(ctx.W * 0.014); cc.stroke(); } });
    smokeLayers(ctx.mk, c, st.t, ctx.W, ctx.H, { x0: ctx.W * 0.82, y0: ctx.H * 0.98, height: ctx.H * 0.6, color: pal.cream, alpha: 0.12, seed: 3, filaments: 4 });
    particles(ctx.mk, c, st.t, ctx.W, ctx.H, { n: 30, seed: 6, color: pal.accent, rise: 0.012, size: [0.7, 2.2], alpha: [0.1, 0.5] });
  },
  transition: dipTransition("255,226,170", 0.5),
  motion: [
    { trans: ["dip", "cross", "dip"], shots: [SH("open", camP.pushDy(1.16, 1.0, 0.02), { reveal: true, text: textIn(0.6, 0.98) }), SH("hero", (u, c) => ({ zoom: lerp(1, 1.1, ease.inOut(u)), dx: Math.sin(u * Math.PI) * c.W * 0.03 }), { text: () => 1, sweep: (u) => clamp((u - 0.1) / 0.65) }), SH("detail", () => ({}), { type: "panel" }), SH("close", (u) => ({ zoom: lerp(1.08, 1, ease.out(u)) }), { text: () => 1, cta: textIn(0, 0.3), sweep: (u) => (u > 0.18 && u < 0.7 ? (u - 0.18) / 0.52 : -1) })] },
    { trans: ["zoom", "wipe", "cross"], shots: [SH("open", camP.focus("focusB", 1.7, 1.0, 0.9), { reveal: true, text: textIn(0.7, 1) }), SH("hero", camP.orbit(1.0, 1.1, 0.025), { text: () => 1, sweep: (u) => clamp((u - 0.2) / 0.6) }), SH("macro", camP.focus("focusA", 1.15, 1.75, 0.95), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) }), SH("close", camP.pushDy(1.12, 1.0, -0.015), { text: () => 1, cta: textIn(0, 0.3), sweep: (u) => (u > 0.25 && u < 0.75 ? (u - 0.25) / 0.5 : -1) })] },
    { trans: ["slide", "dip", "wipe"], shots: [SH("open", camP.truck(1.05, -0.06, 0.02), { reveal: true, text: textIn(0.65, 1) }), SH("hero", camP.focusPan("focusB", "focusC", 1.35), { text: () => 0, sweep: (u) => clamp((u - 0.05) / 0.85) }), SH("detail", () => ({}), { type: "panel" }), SH("close", camP.push(1.0, 1.06), { text: () => 1, cta: textIn(0.05, 0.35), sweep: (u) => (u > 0.2 && u < 0.7 ? (u - 0.2) / 0.5 : -1) })] },
  ],
};

/* =====================================================================
 * 2) نيون تقني — حسب الطبيعة: حذاء (سرعة/مسارات) • كاميرا/بصريات (حلقات وHUD) • وإلا (أرضية شبكية)
 *    3 نسخ: (0) مسارات ضوء (1) عنوان شبحي خلف المنتج (2) انقسام قطري
 * ===================================================================== */
const neon = {
  id: "neon", label: "Neon Technology", groups: ["tech", "electronics", "gadgets", "sport"],
  palette(t, v, nature) {
    let h1, h2;
    if (nature === "optical") { h1 = [185, 265, 160][v]; h2 = [28, 330, 45][v]; }
    else if (nature === "shoe") { h1 = [210, 320, 165][v]; h2 = [290, 30, 275][v]; }
    else { h1 = t.neutral || t.hue == null ? 205 : (t.hue + 180) % 360; if (h1 > 60 && h1 < 170) h1 = 195; h1 = (h1 + v * 55) % 360; h2 = (h1 + 80) % 360; }
    return { h1, h2, c1: rgbs(h1, 1, 0.6), c2: rgbs(h2, 0.95, 0.62), hex1: `hsl(${h1},100%,62%)`, hex2: `hsl(${h2},95%,64%)`, bgTop: hsl(h1, 0.6, 0.035), bgMid: hsl(h1, 0.65, 0.09), vignette: 0.6, nature };
  },
  layouts(kind, t, v) {
    const A = (cx, by, mh, mw) => LAY("left-top", 1, 1, { cx, baseY: by, maxH: mh, maxW: mw }, T(0.07, 0.15, 0.8, 0.2, "left"), { x: 0.5, y: 0.93 });
    const B = (by, mh) => LAY("center-top", 0, 0.3, { cx: 0.5, baseY: by, maxH: mh, maxW: 0.84 }, T(0.5, 0.14, 0.86, 0.15, "center"), { x: 0.5, y: 0.93 });
    if (v === 1) return kind === "tall" ? [LAY("ghost", 0, 1, { cx: 0.5, baseY: 0.74, maxH: 0.5, maxW: 0.8 }, T(0.07, 0.88, 0.5, 0.07, "left"), { x: 0.74, y: 0.915 })] : kind === "land" ? [LAY("ghost", 0, 1, { cx: 0.62, baseY: 0.84, maxH: 0.68, maxW: 0.52 }, T(0.07, 0.9, 0.3, 0.07, "left"), { x: 0.82, y: 0.9 })] : [LAY("ghost", 0, 1, { cx: 0.5, baseY: 0.76, maxH: 0.56, maxW: 0.86 }, T(0.07, 0.9, 0.46, 0.07, "left"), { x: 0.76, y: 0.9 })];
    if (v === 2) return kind === "tall" ? [LAY("diag", -1, 1, { cx: 0.5, baseY: 0.8, maxH: 0.5, maxW: 0.84 }, T(0.93, 0.15, 0.8, 0.14, "right"), { x: 0.74, y: 0.92 })] : [LAY("diag", -1, 1, { cx: 0.46, baseY: 0.86, maxH: 0.6, maxW: 0.82 }, T(0.93, 0.16, 0.66, 0.2, "right"), { x: 0.76, y: 0.93 })];
    if (kind === "sq") return [A(0.53, 0.84, 0.58, 0.84), B(0.84, 0.56)];
    if (kind === "port") return [A(0.53, 0.84, 0.56, 0.84), B(0.85, 0.56)];
    if (kind === "tall") return [{ ...B(0.8, 0.5), pref: 1 }, { ...A(0.52, 0.8, 0.5, 0.84) }];
    return [LAY("land", 1, 1, { cx: 0.68, baseY: 0.82, maxH: 0.68, maxW: 0.52 }, T(0.07, 0.38, 0.38, 0.3, "left"), { x: 0.26, y: 0.8 })];
  },
  titleText: (t, lang, v) => (v === 1 && lang !== "ar" ? t.toUpperCase() : t),
  titleFont: (lang, v) => (s) => (lang === "ar" ? `700 ${s}px ${F.techAr}` : v === 1 ? `700 ${s}px ${F.orbitron}` : `700 ${s}px ${F.techEn}`),
  fitTitle(c, title, lang, box, W, v = 0) { return fitBox(c, this.titleText(title, lang, v), this.titleFont(lang, v), box, { max: W * (v === 1 ? 0.07 : 0.15), min: W * 0.04, maxLines: 2, lh: 1.05, spacing: v === 1 && lang !== "ar" ? 0.1 : 0 }); },
  textBox: textRect, textLum: 0.97,
  layers(ctx) {
    const { mk, W, H, P, R, pal, L, floorY, variant: v, nature, title, lang } = ctx, refl = buildReflection(mk, P, { depth: 0.5, strength: 0.5, blur: 1.6 }), opt = nature === "optical";
    const bgS = staticLayer(mk, W, H, (x) => {
      const g = x.createLinearGradient(0, 0, 0, floorY); g.addColorStop(0, pal.bgTop); g.addColorStop(1, pal.bgMid); x.fillStyle = g; x.fillRect(0, 0, W, floorY + 1);
      const g1 = x.createRadialGradient(W * (v === 2 ? 0.8 : 0.2), H * 0.3, 0, W * (v === 2 ? 0.8 : 0.2), H * 0.3, W * 0.8); g1.addColorStop(0, `hsla(${pal.h1},100%,50%,0.38)`); g1.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g1; x.fillRect(0, 0, W, floorY);
      const g2 = x.createRadialGradient(W * (v === 2 ? 0.1 : 0.88), H * 0.5, 0, W * (v === 2 ? 0.1 : 0.88), H * 0.5, W * 0.7); g2.addColorStop(0, `hsla(${pal.h2},95%,52%,0.4)`); g2.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g2; x.fillRect(0, 0, W, floorY);
      if (v === 2) { x.save(); x.beginPath(); x.moveTo(W * 0.35, 0); x.lineTo(W, 0); x.lineTo(W, floorY); x.lineTo(W * 0.1, floorY); x.closePath(); x.fillStyle = `hsla(${pal.h2},80%,30%,0.22)`; x.fill(); x.restore(); }
      const f = x.createLinearGradient(0, floorY, 0, H); f.addColorStop(0, `hsl(${pal.h1},55%,10%)`); f.addColorStop(1, "#02030a"); x.fillStyle = f; x.fillRect(0, floorY, W, H - floorY);
      const hl = x.createLinearGradient(0, 0, W, 0); hl.addColorStop(0, "rgba(0,0,0,0)"); hl.addColorStop(0.5, `rgba(${pal.c1},0.55)`); hl.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = hl; x.fillRect(0, floorY - 1.5, W, 3);
    });
    const gc = {}, cy = (R.y + R.h * 0.55) / H, px = R.x + R.w * 0.5, gt = lang === "ar" ? title : title.toUpperCase();
    return [
      { id: "bg", depth: 0.3, tags: ["bg"], draw: (c, st) => { c.globalAlpha = 0.2 + 0.8 * st.light; bgS.draw(c); c.globalAlpha = 1; } },
      { id: "ghost", depth: 0.5, tags: ["bg"], when: () => v === 1, draw: (c, st) => ghostTitle(c, gt, W, H, { font: (s) => (lang === "ar" ? `700 ${s}px ${F.techAr}` : `700 ${s}px ${F.orbitron}`), x: W / 2, y: H * (ctx.kind === "tall" ? 0.38 : 0.34), size: W * (lang === "ar" ? 0.3 : 0.2), color: pal.c1, alpha: 0.5 * st.light, dx: Math.sin(st.t * 0.4) * W * 0.01, fillA: 0.06 }) },
      { id: "trails", depth: 0.55, tags: ["bg"], when: () => !opt || v === 0, draw: (c, st) => lightTrails(c, st.t, W, H, { cy, colors: [pal.hex1, pal.hex2, pal.hex1, pal.hex2, "#fff"], count: opt ? 4 : 8, amp: opt ? 0.04 : 0.085, speed: 0.4, glow: st.light, alpha: 0.9 * st.light, seed: 5 + v, tilt: v === 2 ? 0.2 : L.side >= 0 ? -0.1 : 0.1 }) },
      { id: "rings", depth: 0.5, tags: ["bg"], when: () => opt, draw: (c, st) => ringsOptical(c, W, H, px, R.y + R.h * 0.5, st.t, { color: pal.c1, n: 6, alpha: 0.4 * st.light }) },
      { id: "speed", depth: 0.7, tags: ["bg"], when: () => nature === "shoe", draw: (c, st) => speedLines(c, W, H, st.t, { y0: 0.18, y1: 0.8, n: v === 0 ? 16 : 26, color: v === 1 ? pal.c2 : pal.c1, alpha: 0.4 * st.light, seed: 3 + v, dir: v === 2 ? -1 : 1 }) },
      { id: "grid", depth: 0.8, draw: (c, st) => perspectiveGrid(c, W, H, floorY, { color: `rgba(${pal.c1},${opt ? 0.24 : 0.32})`, t: st.t, speed: 0.1, vanish: R.x / W + R.w / W * 0.5 }) },
      { id: "wet", depth: 0.9, draw: (c, st) => floorStreaks(mk, c, W, H, floorY, st.t, { colors: [pal.c1, pal.c2], alpha: 0.2 * st.light, seed: 6 + v }) },
      { id: "halo", depth: 1, draw: (c, st) => { const pulse = 0.85 + 0.15 * Math.sin(st.t * 2.2); backGlow(mk, c, P, R, { color: pal.hex1, size: 0.05, alpha: 0.5 * st.light * pulse * clamp(st.reveal), cache: gc }); } },
      { id: "floor", depth: 1, draw: (c, st) => {
        const pool = c.createRadialGradient(R.x + R.w * P.base.cx, R.baseY, 0, R.x + R.w * P.base.cx, R.baseY, R.w * 1.1); pool.addColorStop(0, `rgba(${pal.c1},${0.4 * st.light})`); pool.addColorStop(1, "rgba(0,0,0,0)"); c.save(); c.translate(0, R.baseY); c.scale(1, 0.22); c.translate(0, -R.baseY); c.fillStyle = pool; c.fillRect(0, R.baseY - R.w * 1.2, W, R.w * 2.4); c.restore();
        drawReflection(c, refl, P, R, 0.9 * clamp(st.reveal * 1.2 * st.light)); drawGroundShadow(mk, c, P, R, { lightDir: -1, k: 0.14, len: 0.35, strength: 0.9 }); } },
      { id: "product", depth: 1 },
      { id: "hud", depth: 1, when: () => opt, draw: (c, st) => hudBrackets(c, R, st.t, { color: pal.c1, alpha: 0.7 * st.light * clamp(st.reveal) }) },
      { id: "front-trail", depth: 1.3, when: () => v !== 1, draw: (c, st) => lightTrails(c, st.t, W, H, { cy: (R.baseY / H) + 0.04, colors: [pal.hex2], count: 2, amp: 0.03, speed: 0.55, alpha: 0.5 * st.light, thick: 0.7, seed: 77 + v, span: [-0.1, 1.1] }) },
      { id: "sparks", depth: 1.25, draw: (c, st) => particles(mk, c, st.t, W, H, { n: 34, seed: 7, color: pal.c1, rise: 0.02, sway: 0.01, size: [0.8, 2.6], alpha: [0.2, 0.8], bokeh: 0.1, twinkle: 2.2 }) },
      { id: "bokeh-fg", depth: 1.5, draw: (c, st) => bokehFG(mk, c, st.t, W, H, { color: pal.c2, n: 5, alpha: 0.12 * st.light, zone: "sides", seed: 19 + v }) },
    ];
  },
  onProduct(c, st, ctx) {
    const { mk, P, R, pal } = ctx, K = (ctx.cache ||= {}); if (!K.a) { K.a = buildRim(mk, P, R, { color: pal.c1, side: -1, width: 0.013 }); K.b = buildRim(mk, P, R, { color: pal.c2, side: 1, width: 0.013 }); }
    drawRim(c, K.a, R, 0.62 * st.light); drawRim(c, K.b, R, 0.55 * st.light); glint(mk, c, P, R, st.sweep, { color: pal.c1, width: 0.05, strength: 0.3, lum: ctx.traits.lum, cap: 0.3 });
  },
  drawText(c, st, ctx) {
    const { pal, variant: v } = ctx, ar = ctx.lang === "ar";
    drawTitleBlock(c, st, ctx, { skew: v === 1 ? 0 : ar ? -0.12 : -0.2, lh: 1.04, fill: (cc, y0, h) => vgrad(cc, y0, y0 + h * 1.15, [[0, "#ffffff"], [0.6, "#e8f2ff"], [1, `rgb(${pal.c1})`]]), glow: `rgba(${pal.c1},0.75)`, glowBlur: 0.3, shadow: { color: "rgba(0,0,40,0.55)", dx: 0.02, dy: 0.03 }, subFont: (lang) => (s) => (lang === "ar" ? `700 ${s}px ${F.techAr}` : `700 ${s}px ${F.techEn}`), subFill: `rgba(${pal.c1},1)`, subScale: 0.34, subDy: 0.95, subSpacing: 0.1,
      ornament: (cc, o) => { if (v === 1) return; const w = Math.min(o.W * 0.34, o.fit.w), x0 = o.L.text.align === "center" ? o.x - w / 2 : o.L.text.align === "left" ? o.x : o.x - w; const g = cc.createLinearGradient(x0, 0, x0 + w, 0); g.addColorStop(0, `rgba(${pal.c1},0)`); g.addColorStop(0.2, `rgb(${pal.c1})`); g.addColorStop(0.8, `rgb(${pal.c2})`); g.addColorStop(1, `rgba(${pal.c2},0)`); cc.save(); cc.globalAlpha = o.a; cc.strokeStyle = g; cc.shadowColor = `rgba(${pal.c1},0.9)`; cc.shadowBlur = o.s * 0.3; cc.lineWidth = Math.max(2.5, o.W * 0.0032); cc.beginPath(); cc.moveTo(x0, o.y); cc.lineTo(x0 + w, o.y); cc.stroke(); cc.restore(); } });
  },
  drawCta(c, st, ctx) { const { pal, variant: v } = ctx; ctaDraw(c, st, ctx, ["pill", "brackets", "skew"][v], { a: pal.c1, b: pal.c2, text: "#fff", glow: pal.c1 }); },
  drawDetail(c, st, ctx, D) {
    const { pal, W, variant: v } = ctx;
    macroPanel(c, st, ctx, D, { wFrac: 0.78, sweep: pal.c1, label: "#fff", labelGlow: `rgba(${pal.c1},0.9)`, panelBg: "#02030a", dx: v === 2 ? -0.04 : 0,
      clip: (cc, x0, y0, s) => { if (v === 1) { cc.beginPath(); cc.moveTo(x0 + s * 0.12, y0); cc.lineTo(x0 + s, y0); cc.lineTo(x0 + s * 0.88, y0 + s); cc.lineTo(x0, y0 + s); cc.closePath(); } else { cc.beginPath(); cc.arc(x0 + s / 2, y0 + s / 2, s / 2, 0, TAU); } cc.clip(); },
      frame: (cc, x0, y0, s) => { cc.save(); cc.shadowColor = `rgba(${pal.c1},0.95)`; cc.shadowBlur = s * 0.05; const g = cc.createLinearGradient(x0, y0, x0 + s, y0 + s); g.addColorStop(0, `rgb(${pal.c1})`); g.addColorStop(1, `rgb(${pal.c2})`); cc.strokeStyle = g; cc.lineWidth = Math.max(4, W * 0.006); cc.beginPath(); if (v === 1) { cc.moveTo(x0 + s * 0.12, y0); cc.lineTo(x0 + s, y0); cc.lineTo(x0 + s * 0.88, y0 + s); cc.lineTo(x0, y0 + s); cc.closePath(); } else cc.arc(x0 + s / 2, y0 + s / 2, s / 2, 0, TAU); cc.stroke(); cc.restore(); } });
    particles(ctx.mk, c, st.t, W, ctx.H, { n: 30, seed: 7, color: pal.c1, rise: 0.02, size: [0.8, 2.4], alpha: [0.2, 0.7] });
  },
  transition: (c, k, ctx) => { const a = Math.sin(clamp(k) * Math.PI); c.fillStyle = `rgba(${ctx.pal.c1},${0.5 * a * a})`; c.fillRect(0, 0, ctx.W, ctx.H); c.fillStyle = `rgba(0,0,10,${0.6 * a})`; c.fillRect(0, 0, ctx.W, ctx.H); },
  motion: [
    { trans: ["wipe", "cross", "zoom"], shots: [SH("open", camP.pushDy(1.16, 1.0, 0.02), { reveal: true, text: textIn(0.6, 0.98) }), SH("hero", (u, c) => ({ zoom: lerp(1, 1.09, ease.inOut(u)), dx: Math.sin(u * Math.PI) * c.W * 0.035 }), { text: () => 1, sweep: (u) => clamp((u - 0.1) / 0.65) }), SH("detail", () => ({}), { type: "panel" }), SH("close", (u) => ({ zoom: lerp(1.08, 1, ease.out(u)) }), { text: () => 1, cta: textIn(0, 0.3), sweep: (u) => (u > 0.18 && u < 0.7 ? (u - 0.18) / 0.52 : -1) })] },
    { trans: ["slide", "wipe", "dip"], shots: [SH("open", camP.truck(1.08, 0.08, -0.02), { reveal: true, text: textIn(0.7, 1) }), SH("hero", camP.orbit(1.02, 1.14, -0.03), { text: () => 1, sweep: (u) => clamp((u - 0.2) / 0.6) }), SH("macro", camP.focus("focusA", 1.1, 1.7, 0.95), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) }), SH("close", camP.pushDy(1.14, 1.0, -0.02), { text: () => 1, cta: textIn(0, 0.3), sweep: (u) => (u > 0.25 && u < 0.75 ? (u - 0.25) / 0.5 : -1) })] },
    { trans: ["zoom", "slide", "wipe"], shots: [SH("open", camP.focus("focusB", 1.8, 1.0, 0.9), { reveal: true, text: textIn(0.7, 1) }), SH("hero", camP.focusPan("focusB", "focusC", 1.3), { text: () => 0, sweep: (u) => clamp((u - 0.05) / 0.85) }), SH("detail", () => ({}), { type: "panel" }), SH("close", camP.orbit(1.06, 1.0, 0.02), { text: () => 1, cta: textIn(0.05, 0.35), sweep: (u) => (u > 0.2 && u < 0.7 ? (u - 0.2) / 0.5 : -1) })] },
  ],
};

/* =====================================================================
 * 3) طعام دافئ — 3 نسخ: (0) إضاءة خلفية وعنوان علوي (1) شرائح ضوء نافذة ومنتج جانبي (2) إضاءة أعياد وعنوان سفلي
 * ===================================================================== */
const food = {
  id: "food", label: "Warm Food", groups: ["food", "sweets", "dates", "bakery", "grocery"],
  palette(t, v) { const h = [28, 20, 34][v]; return { h, ember: rgbs(h + 2, 1, 0.58), amber: rgbs(h + 4, 1, 0.68), cream: "255,244,222", bgTop: ["#0d0603", "#0a0405", "#08070a"][v], bgMid: [hsl(h, 0.7, 0.1), hsl(h, 0.6, 0.085), hsl(h + 10, 0.4, 0.07)][v], vignette: 0.58, c1: rgbs(h + 4, 1, 0.68) }; },
  layouts(kind, t, v) {
    const top = (by, mh, mw) => LAY("top", 0, 1, { cx: 0.5, baseY: by, maxH: mh, maxW: mw }, T(0.5, 0.15, 0.88, 0.16, "center"), { x: 0.5, y: 0.93 });
    if (v === 1) return kind === "tall" ? [LAY("side-window", 0, 1, { cx: 0.5, baseY: 0.62, maxH: 0.34, maxW: 0.9 }, T(0.5, 0.78, 0.86, 0.14, "center"), { x: 0.5, y: 0.94 })] : [LAY("side-window", -1, 1, { cx: 0.33, baseY: 0.84, maxH: 0.56, maxW: 0.58 }, T(0.94, 0.24, 0.35, 0.4, "right"), { x: 0.74, y: 0.9 })];
    if (v === 2) return kind === "tall" ? [LAY("lights-low", 0, 1, { cx: 0.5, baseY: 0.58, maxH: 0.36, maxW: 0.9 }, T(0.5, 0.76, 0.88, 0.14, "center"), { x: 0.5, y: 0.935 })] : [LAY("lights-low", 0, 1, { cx: 0.5, baseY: 0.62, maxH: 0.42, maxW: 0.84 }, T(0.5, 0.8, 0.88, 0.14, "center"), { x: 0.5, y: 0.94 })];
    const left = LAY("left", 1, 0.2, { cx: 0.64, baseY: 0.84, maxH: 0.56, maxW: 0.64 }, T(0.07, 0.24, 0.4, 0.4, "left"), { x: 0.27, y: 0.93 });
    if (kind === "sq") return [top(0.87, 0.55, 0.86), left]; if (kind === "port") return [top(0.88, 0.56, 0.88), left]; if (kind === "tall") return [top(0.8, 0.42, 0.92)];
    return [LAY("land", 1, 1, { cx: 0.68, baseY: 0.86, maxH: 0.7, maxW: 0.5 }, T(0.07, 0.38, 0.34, 0.3, "left"), { x: 0.24, y: 0.8 })];
  },
  titleText: (t) => t,
  titleFont: (lang, v) => (s) => (lang === "ar" ? (v === 2 ? `700 ${s}px ${F.serifAr}` : `400 ${s}px ${F.foodAr}`) : v === 2 ? `italic 700 ${s}px ${F.serifEnI}` : `400 ${s}px ${F.foodEn}`),
  fitTitle(c, title, lang, box, W, v = 0) { return fitBox(c, title, this.titleFont(lang, v), box, { max: W * (v === 2 ? 0.14 : 0.17), min: W * 0.05, maxLines: 2, lh: v === 2 ? 1.05 : 1.02 }); },
  textBox: textRect, textLum: 0.95,
  layers(ctx) {
    const { mk, W, H, P, R, pal, L, floorY, variant: v } = ctx, refl = buildReflection(mk, P, { depth: 0.32, strength: 0.18, blur: 3 }), cx = R.x + R.w * 0.5;
    const bgS = staticLayer(mk, W, H, (x) => {
      const g = x.createLinearGradient(0, 0, 0, floorY); g.addColorStop(0, pal.bgTop); g.addColorStop(1, pal.bgMid); x.fillStyle = g; x.fillRect(0, 0, W, floorY + 2);
      const b = x.createRadialGradient(cx, R.y + R.h * 0.35, 0, cx, R.y + R.h * 0.35, W * 0.78); b.addColorStop(0, `rgba(${pal.ember},0.58)`); b.addColorStop(0.35, `rgba(${pal.ember},0.2)`); b.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = b; x.fillRect(0, 0, W, floorY + 2);
      if (v === 1) { x.save(); x.globalCompositeOperation = "lighter"; for (let i = 0; i < 7; i++) { const x0 = -W * 0.2 + i * W * 0.17, g2 = x.createLinearGradient(x0, 0, x0 + W * 0.3, H); g2.addColorStop(0, `rgba(${pal.amber},0.2)`); g2.addColorStop(1, `rgba(${pal.amber},0)`); x.fillStyle = g2; x.beginPath(); x.moveTo(x0, 0); x.lineTo(x0 + W * 0.07, 0); x.lineTo(x0 + W * 0.55, floorY); x.lineTo(x0 + W * 0.4, floorY); x.closePath(); x.fill(); } x.restore(); }
      x.drawImage(woodSurface(mk, W, H, floorY, { seed: 4 + v, base: v === 2 ? ["#241209", "#0a0503"] : ["#3a1d0b", "#0e0602"] }), 0, 0);
      const hl = x.createLinearGradient(0, 0, W, 0); hl.addColorStop(0, "rgba(255,190,110,0)"); hl.addColorStop(0.5, "rgba(255,190,110,0.28)"); hl.addColorStop(1, "rgba(255,190,110,0)"); x.fillStyle = hl; x.fillRect(0, floorY - 1.5, W, 3);
      const wp = x.createRadialGradient(cx, floorY + H * 0.03, 0, cx, floorY + H * 0.03, W * 0.6); wp.addColorStop(0, `rgba(${pal.ember},0.3)`); wp.addColorStop(1, "rgba(0,0,0,0)"); x.save(); x.translate(0, floorY); x.scale(1, 0.3); x.translate(0, -floorY); x.fillStyle = wp; x.fillRect(0, floorY - H, W, H * 2); x.restore();
    });
    const gc = {};
    return [
      { id: "bg", depth: 0.3, tags: ["bg"], draw: (c, st) => { c.globalAlpha = 0.2 + 0.8 * st.light; bgS.draw(c); c.globalAlpha = 1; } },
      { id: "rays", depth: 0.45, tags: ["bg"], when: () => v !== 2, draw: (c, st) => lightRays(c, W, H, { x: v === 1 ? 0.1 : 0.78, y: -0.06, color: pal.amber, alpha: 0.08 * st.light, spread: 0.8, reach: 1.0, n: 6, t: st.t, seed: 3 }) },
      { id: "fairy", depth: 0.5, tags: ["bg"], when: () => v === 2, draw: (c, st) => fairyLights(mk, c, st.t, W, H, { color: pal.amber, rows: 3, per: 9, alpha: 0.75 * st.light }) },
      { id: "palm", depth: 0.55, tags: ["bg"], when: () => v === 1, draw: (c, st) => palmShadow(c, W, H, st.t, { x: 0.05, y: -0.03, alpha: 0.35, size: 0.5 }) },
      { id: "embers-back", depth: 0.6, tags: ["bg"], draw: (c, st) => particles(mk, c, st.t, W, H, { n: 34, seed: 5, color: pal.ember, rise: 0.05, sway: 0.03, size: [1.2, 3.6], alpha: [0.3, 0.95], bokeh: 0.2, twinkle: 2.6, area: [0, 0.05, 1, 0.8] }) },
      { id: "steam", depth: 0.8, draw: (c, st) => smokeLayers(mk, c, st.t, W, H, { x0: cx, y0: R.y + R.h * 0.3, height: H * 0.28, color: pal.cream, alpha: 0.12 * st.light, seed: 12 + v, filaments: 4, plume: false, drift: 0.05, speed: 0.05, width: 0.9 }) },
      { id: "backlight", depth: 1, draw: (c, st) => backGlow(mk, c, P, R, { color: `rgb(${pal.ember})`, size: 0.045, alpha: 0.42 * st.light * clamp(st.reveal), cache: gc }) },
      { id: "floor", depth: 1, draw: (c, st) => { drawReflection(c, refl, P, R, 0.8 * clamp(st.reveal * st.light)); drawGroundShadow(mk, c, P, R, { lightDir: v === 1 ? 1 : -1, k: 0.13, len: 0.35, strength: 0.9, softness: 1.4 }); } },
      { id: "product", depth: 1 },
      { id: "haze", depth: 1.1, draw: (c, st) => hazeBand(mk, c, st.t, W, H, floorY + H * 0.01, { color: pal.amber, alpha: 0.05 * st.light, n: 5, seed: 5 }) },
      { id: "embers-front", depth: 1.3, draw: (c, st) => particles(mk, c, st.t, W, H, { n: 18, seed: 11, color: pal.ember, rise: 0.065, sway: 0.04, size: [2, 5], alpha: [0.35, 1], bokeh: 0.3, twinkle: 3, area: [0, 0.1, 1, 0.85] }) },
      { id: "bokeh-fg", depth: 1.5, draw: (c, st) => bokehFG(mk, c, st.t, W, H, { color: pal.amber, n: 6, alpha: 0.16 * st.light, zone: "bottom", seed: 23 + v }) },
    ];
  },
  onProduct(c, st, ctx) {
    const { mk, P, R, pal } = ctx, K = (ctx.cache ||= {}); if (!K.rim) K.rim = buildRim(mk, P, R, { color: pal.amber, side: 1, width: 0.012 });
    drawRim(c, K.rim, R, 0.4 * st.light); glint(mk, c, P, R, st.sweep, { color: "255,225,170", width: 0.06, strength: 0.26, lum: ctx.traits.lum, cap: 0.28 });
  },
  drawText(c, st, ctx) {
    const { pal, variant: v } = ctx;
    drawTitleBlock(c, st, ctx, { lh: v === 2 ? 1.05 : 1.0, fill: (cc, y0, h) => (v === 1 ? vgrad(cc, y0, y0 + h * 1.1, [[0, "#ffe9b8"], [0.5, `rgb(${pal.amber})`], [1, "#e0731f"]]) : vgrad(cc, y0, y0 + h * 1.1, [[0, "#ffffff"], [0.55, "#fff1d8"], [1, "#ffc77a"]])), glow: `rgba(${pal.ember},0.5)`, glowBlur: 0.22, shadow: { color: "rgba(20,6,0,0.8)", dx: 0.03, dy: 0.05 }, subFont: (lang) => (s) => (lang === "ar" ? `700 ${s}px ${F.uiAr}` : `700 ${s}px ${F.ui}`), subFill: "rgba(255,235,205,0.95)", subScale: 0.3, subDy: 0.9 });
  },
  drawCta(c, st, ctx) { const { pal, variant: v } = ctx; ctaDraw(c, st, ctx, ["pill", "ribbon", "circle"][v], { a: "255,210,122", b: "255,154,58", text: "#2a1000", glow: pal.ember, light: "#ffe9c4" }); },
  drawDetail(c, st, ctx, D) {
    const { W, pal, variant: v } = ctx;
    macroPanel(c, st, ctx, D, { wFrac: 0.84, sweep: "255,225,170", label: "#ffe9c4", labelGlow: `rgba(${pal.ember},0.6)`, panelBg: "#120804", dx: v === 1 ? 0.03 : 0,
      clip: (cc, x0, y0, s) => { rr(cc, x0, y0, s, s, s * (v === 2 ? 0.5 : 0.09)); cc.clip(); },
      frame: (cc, x0, y0, s) => { cc.save(); cc.shadowColor = `rgba(${pal.ember},0.7)`; cc.shadowBlur = s * 0.04; cc.strokeStyle = "#ffcf8a"; cc.lineWidth = Math.max(3, W * 0.004); rr(cc, x0, y0, s, s, s * (v === 2 ? 0.5 : 0.09)); cc.stroke(); cc.restore(); } });
    particles(ctx.mk, c, st.t, W, ctx.H, { n: 26, seed: 5, color: pal.ember, rise: 0.05, size: [1.5, 4], alpha: [0.3, 0.9], bokeh: 0.2 });
  },
  transition: dipTransition("255,170,80", 0.45),
  motion: [
    { trans: ["zoom", "cross", "dip"], shots: [SH("open", camP.pushDy(1.16, 1.0, 0.02), { reveal: true, text: textIn(0.6, 0.98) }), SH("hero", (u, c) => ({ zoom: lerp(1, 1.12, ease.inOut(u)), dx: Math.sin(u * Math.PI) * c.W * 0.02 }), { text: () => 1, sweep: (u) => clamp((u - 0.1) / 0.65) }), SH("detail", () => ({}), { type: "panel" }), SH("close", (u) => ({ zoom: lerp(1.08, 1, ease.out(u)) }), { text: () => 1, cta: textIn(0, 0.3), sweep: (u) => (u > 0.18 && u < 0.7 ? (u - 0.18) / 0.52 : -1) })] },
    { trans: ["slide", "zoom", "cross"], shots: [SH("open", camP.truck(1.08, -0.07, 0.02), { reveal: true, text: textIn(0.7, 1) }), SH("hero", camP.focus("focusA", 1.0, 1.45, 0.7), { text: () => 1, sweep: (u) => clamp((u - 0.2) / 0.6) }), SH("macro", camP.focusPan("focusA", "focusC", 1.55), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) }), SH("close", camP.pushDy(1.12, 1.0, -0.015), { text: () => 1, cta: textIn(0, 0.3), sweep: (u) => (u > 0.25 && u < 0.75 ? (u - 0.25) / 0.5 : -1) })] },
    { trans: ["wipe", "dip", "zoom"], shots: [SH("open", camP.focus("focusB", 1.7, 1.0, 0.9), { reveal: true, text: textIn(0.7, 1) }), SH("hero", camP.orbit(1.0, 1.1, 0.025), { text: () => 1, sweep: (u) => clamp((u - 0.05) / 0.85) }), SH("detail", () => ({}), { type: "panel" }), SH("close", camP.push(1.0, 1.07), { text: () => 1, cta: textIn(0.05, 0.35), sweep: (u) => (u > 0.2 && u < 0.7 ? (u - 0.2) / 0.5 : -1) })] },
  ],
};

export const RECIPES = { perfume, neon, food };
export function recipeForGroup(group) { const g = String(group || "").toLowerCase(); for (const r of Object.values(RECIPES)) if (r.groups.includes(g)) return r.id; return "perfume"; }
export { F, rgbs, staticLayer, textRect, LAY, T, ctaDraw, drawTitleBlock, macroPanel, camP, SH, textIn };

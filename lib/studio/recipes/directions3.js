/* المخرج الفني — المرحلة 2: 6 أنماط إضافية (بيئات/خامات/إضاءة مختلفة) */
import { _H } from "./directions.js";
import { popColor } from "./intel.js";
import { clamp, TAU, buildReflection, drawReflection, buildRim, drawRim, hazeBand, particles, speedLines, fitBox, rr, sunburst, bokehFG, lightRays } from "./fx.js";
import { F, staticLayer, T, ctaDraw, drawTitleBlock, camP, SH, textIn } from "./recipes.js";
const { texOf, kitOf, kitFx2, softbox, fillTex, base, lay, palette, titleFill, drawGroundShadow, contactAO } = _H;
const mk3 = (o) => ({ ...base, textLum: 0.9, titleText: (t, l) => (l === "ar" ? t : t.toUpperCase()), palette: (t, v, n, opts) => ({ ...palette(kitOf(opts)), vignette: 0.5 }), ...o });
const hsl = (h, s, l, a = 1) => `hsla(${h},${Math.max(0, s)}%,${Math.max(2, Math.min(97, l))}%,${a})`;
const rim = (col, a = 0.35, side = 1) => (c, st, ctx) => { const { mk, P, R } = ctx, K = (ctx.cache ||= {}); K.r ||= buildRim(mk, P, R, { color: col, side, width: 0.01 }); drawRim(c, K.r, R, a * st.light); };
const std = (ctx, { bg, back, front, floor }) => { const { mk, P, R } = ctx; return [
  { id: "bg", depth: 0.4, tags: ["bg"], draw: (c, st) => { c.globalAlpha = 0.3 + 0.7 * st.light; c.save(); c.translate(ctx.W / 2, ctx.H / 2); c.scale(1.14, 1.14); c.translate(-ctx.W / 2, -ctx.H / 2); bg.draw(c); c.restore(); c.globalAlpha = 1; } },
  ...(back ? [{ id: "back", depth: 0.65, tags: ["bg"], draw: back }] : []),
  { id: "floor", depth: 1, draw: floor || ((c) => { drawGroundShadow(mk, c, P, R, { lightDir: 1, k: 0.14, len: 0.5, strength: 0.8, softness: 1 }); contactAO(c, P, R, { strength: 0.85 }); }) },
  { id: "product" }, ...(front ? [{ id: "front", depth: 1.2, draw: front }] : []) ]; };
const mot = (trans, a, b, c2, d, extra) => [{ trans, shots: [a, b, c2, d], extra: [extra] }];

/* 1) رخام أبيض بإضاءة نافذة وتفاصيل ذهبية — عطور/مجوهرات/تجميل/ساعات (فاتح وأنيق) */
const marble = mk3({
  id: "marble", label: "Marble & Gold", textLum: 0.08, centerSmall: true,
  layouts(kind) { if (kind === "land") return [lay("mb-l", { cx: 0.68, baseY: 0.84, maxH: 0.66, maxW: 0.4 }, T(0.07, 0.4, 0.4, 0.26, "left"), { x: 0.27, y: 0.82 }, 1)]; return [lay("mb-a", { cx: 0.62, baseY: 0.8, maxH: 0.58, maxW: 0.56 }, T(0.07, 0.16, 0.4, 0.24, "left"), { x: 0.28, y: 0.92 }, 1), lay("mb-b", { cx: 0.5, baseY: 0.78, maxH: 0.52, maxW: 0.7 }, T(0.5, 0.9, 0.8, 0.06, "center"), { x: 0.5, y: 0.95 })]; },
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.messiri}` : `600 ${s}px ${F.playfair}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), box, { max: W * 0.075, min: W * 0.04, maxLines: 2, lh: 1.08, spacing: l === "ar" ? 0 : 0.12 }); },
  layers(ctx) { const { mk, W, H, P, R } = ctx, k = kitOf(ctx), fy = R.baseY - H * 0.05, refl = buildReflection(mk, P, { depth: 0.35, strength: 0.4, blur: 1.4 });
    const bg = staticLayer(mk, W, H, (x) => { const g = x.createLinearGradient(0, 0, 0, fy); g.addColorStop(0, "#f4efe8"); g.addColorStop(1, "#e2d9cc"); x.fillStyle = g; x.fillRect(0, 0, W, H); const f = x.createLinearGradient(0, fy, 0, H); f.addColorStop(0, "#efe9e0"); f.addColorStop(1, "#cfc4b4"); x.fillStyle = f; x.fillRect(0, fy, W, H - fy); fillTex(x, W, H, texOf(ctx, "marble-white"), { scale: 1.2, alpha: 0.7, mode: "multiply", rect: [0, fy, W, H - fy] }); x.strokeStyle = "rgba(190,150,70,0.85)"; x.lineWidth = Math.max(2, W * 0.002); x.beginPath(); x.arc(W * 0.86, H * 0.16, W * 0.2, 0, TAU); x.stroke(); x.beginPath(); x.arc(W * 0.86, H * 0.16, W * 0.23, 0, TAU); x.stroke(); });
    return std(ctx, { bg, back: (c, st) => { lightRays(c, W, H, { x: 0.12, y: -0.05, color: "255,244,220", alpha: 0.2 * st.light, spread: 0.45, t: st.t }); }, front: (c, st) => particles(mk, c, st.t, W, H, { n: 12, seed: 4, color: "230,190,110", rise: -0.004, size: [1, 2.4], alpha: [0.2, 0.7], twinkle: 3 }),
      floor: (c, st) => { drawReflection(c, refl, P, R, 0.55 * clamp(st.reveal * st.light)); drawGroundShadow(mk, c, P, R, { lightDir: -1, k: 0.16, len: 0.6, strength: 0.5, softness: 1.5 }); contactAO(c, P, R, { strength: 0.6 }); } }); },
  onProduct: rim("255,244,220", 0.3, 1),
  drawText(c, st, ctx) { drawTitleBlock(c, st, { ...ctx, sub: ctx.sub }, { fill: "#2a2118", lh: 1.08, subFont: (l) => (s) => `500 ${s}px ${F.cairo}`, subFill: "rgba(42,33,24,0.75)", subScale: 0.3, subDy: 1.15 }); },
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "lines", { a: "160,120,40", text: "#2a2118", glow: "160,120,40" }); },
  motion: mot(["cross", "iris", "dip"], SH("open", camP.rise(1.0, 1.08), { reveal: true, text: textIn(0.6, 1) }), SH("hero", camP.drift(1.05, 0.02, -0.02), { text: () => 1 }), SH("detail", camP.focus("focusA", 1.15, 1.7, 0.9), { text: () => 0 }), SH("close", camP.pullback(1.1, 1.0), { text: () => 1, cta: textIn(0, 0.3) }), SH("macro", camP.focus("focusB", 1.2, 1.8, 0.9), { text: () => 0 })),
});

/* 2) مقهى بنهار دافئ: نافذة بوكيه + طاولة خشب + نبتة أمامية — مشروبات/مخبوزات */
const cafe = mk3({
  id: "cafe", label: "Daylight Cafe", textLum: 0.96, centerSmall: true,
  layouts(kind) { if (kind === "land") return [lay("cf-l", { cx: 0.68, baseY: 0.86, maxH: 0.7, maxW: 0.4 }, T(0.07, 0.38, 0.42, 0.28, "left"), { x: 0.27, y: 0.84 }, 1)]; return [lay("cf-a", { cx: 0.64, baseY: 0.84, maxH: 0.6, maxW: 0.54 }, T(0.07, 0.2, 0.42, 0.26, "left"), { x: 0.28, y: 0.92 }, 1), lay("cf-b", { cx: 0.5, baseY: 0.8, maxH: 0.56, maxW: 0.7 }, T(0.5, 0.1, 0.84, 0.1, "center"), { x: 0.5, y: 0.945 })]; },
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.rakkas}` : `700 ${s}px ${F.playfair}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), box, { max: W * 0.085, min: W * 0.04, maxLines: 2, lh: 1.05, spacing: 0 }); },
  titleText: (t) => t,
  layers(ctx) { const { mk, W, H, P, R } = ctx, k = kitOf(ctx), fy = R.baseY - H * 0.06;
    const bg = staticLayer(mk, W, H, (x) => { const g = x.createLinearGradient(0, 0, 0, fy); g.addColorStop(0, "#5a3b25"); g.addColorStop(1, "#8a5a38"); x.fillStyle = g; x.fillRect(0, 0, W, H); x.fillStyle = "#e9c88a"; x.fillRect(W * 0.52, H * 0.04, W * 0.42, fy - H * 0.2); const w2 = x.createLinearGradient(0, 0, 0, fy); w2.addColorStop(0, "rgba(255,230,170,0.9)"); w2.addColorStop(1, "rgba(255,200,120,0.5)"); x.fillStyle = w2; x.fillRect(W * 0.52, H * 0.04, W * 0.42, fy - H * 0.2); x.fillStyle = "rgba(60,36,20,0.9)"; x.fillRect(W * 0.72 - W * 0.006, H * 0.04, W * 0.012, fy - H * 0.2); const f = x.createLinearGradient(0, fy, 0, H); f.addColorStop(0, "#9b6a42"); f.addColorStop(1, "#4a2c18"); x.fillStyle = f; x.fillRect(0, fy, W, H - fy); fillTex(x, W, H, texOf(ctx, "wood-warm"), { scale: 1.1, alpha: 0.6, mode: "multiply", rect: [0, fy, W, H - fy] }); });
    return std(ctx, { bg, back: (c, st) => { bokehFG(mk, c, st.t, W, H, { color: "255,220,150", n: 12, seed: 3, alpha: 0.42 * st.light, zone: "top" }); kitFx2(ctx, c, st, "back", { noLeaves: true }); }, front: (c, st) => { kitFx2(ctx, c, st, "front"); hazeBand(mk, c, st.t, W, H, R.baseY, { color: "255,235,200", alpha: 0.05 * st.light, n: 3, seed: 7 }); },
      floor: (c) => { drawGroundShadow(mk, c, P, R, { lightDir: -1, k: 0.18, len: 0.6, strength: 0.75, softness: 1.2 }); contactAO(c, P, R, { strength: 0.85 }); } }); },
  onProduct: rim("255,225,170", 0.35, 1),
  drawText(c, st, ctx) { drawTitleBlock(c, st, ctx, { fill: "#fff3dc", lh: 1.05, shadow: { color: "rgba(40,20,8,0.55)", dx: 0.02, dy: 0.03 }, subFont: (l) => (s) => `500 ${s}px ${F.cairo}`, subFill: "rgba(255,243,220,0.9)", subScale: 0.3, subDy: 1.15 }); },
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "ribbon", { a: "255,214,140", text: "#3a2210", glow: "255,214,140" }); },
  motion: mot(["slideup", "iris", "cross"], SH("open", camP.rise(1.0, 1.1), { reveal: true, text: textIn(0.5, 0.95) }), SH("hero", camP.drift(1.05, -0.02, 0.025), { text: () => 1 }), SH("detail", camP.focus("focusB", 1.15, 1.75, 0.9), { text: () => 0 }), SH("close", camP.pullback(1.1, 1.0), { text: () => 1, cta: textIn(0, 0.3) }), SH("macro", camP.focus("focusC", 1.2, 1.7, 0.9), { text: () => 0 })),
});

/* 3) شارع/خرسانة بإطار ستنسل ولطخة لون — أحذية/أزياء/إكسسوارات */
const street = mk3({
  id: "street", label: "Street Concrete", textLum: 0.97, centerSmall: true, wcap: { tall: 0.84, port: 0.88 },
  layouts(kind) { if (kind === "land") return [lay("st-l", { cx: 0.66, baseY: 0.86, maxH: 0.68, maxW: 0.46 }, T(0.06, 0.34, 0.4, 0.3, "left"), { x: 0.26, y: 0.84 }, 1)]; return [lay("st-a", { cx: 0.56, baseY: 0.8, maxH: 0.5, maxW: 0.86 }, T(0.06, 0.12, 0.7, 0.2, "left"), { x: 0.28, y: 0.93 }), lay("st-b", { cx: 0.46, baseY: 0.82, maxH: 0.52, maxW: 0.8 }, T(0.94, 0.12, 0.7, 0.2, "right"), { x: 0.72, y: 0.93 })]; },
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.rakkas}` : `400 ${s}px ${F.bebas}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), box, { max: W * 0.13, min: W * 0.05, maxLines: 2, lh: 0.98, spacing: l === "ar" ? 0 : 0.04 }); },
  layers(ctx) { const { mk, W, H, P, R } = ctx, k = kitOf(ctx), pc = popColor(k, ctx.traits), fy = R.baseY - H * 0.05;
    const bg = staticLayer(mk, W, H, (x) => { x.fillStyle = "#4a4a4c"; x.fillRect(0, 0, W, H); fillTex(x, W, H, texOf(ctx, "concrete-fine"), { scale: 1.3, alpha: 0.9, mode: "overlay", rect: [0, 0, W, H] }); const g = x.createRadialGradient(W * 0.55, H * 0.4, 0, W * 0.55, H * 0.4, W * 0.8); g.addColorStop(0, "rgba(255,255,255,0.22)"); g.addColorStop(1, "rgba(0,0,0,0.5)"); x.fillStyle = g; x.fillRect(0, 0, W, H); x.fillStyle = hsl(pc.h, 85, 55, 0.92); x.save(); x.translate(W * 0.55, H * 0.46); x.rotate(-0.09); rr(x, -W * 0.34, -H * 0.2, W * 0.68, H * 0.32, W * 0.02); x.fill(); x.restore(); x.strokeStyle = "rgba(255,255,255,0.85)"; x.lineWidth = Math.max(3, W * 0.004); x.setLineDash([W * 0.03, W * 0.015]); x.strokeRect(W * 0.05, H * 0.05, W * 0.9, H * 0.9); x.setLineDash([]); x.fillStyle = "rgba(0,0,0,0.35)"; x.fillRect(0, fy, W, H - fy); });
    return std(ctx, { bg, back: (c, st) => speedLines(c, W, H, st.t, { y0: 0.3, y1: 0.7, n: 10, color: "255,255,255", alpha: 0.16 * st.light, seed: 11, dir: -1 }), floor: (c) => { drawGroundShadow(mk, c, P, R, { lightDir: 1, k: 0.15, len: 0.55, strength: 0.9, softness: 0.9 }); contactAO(c, P, R, { strength: 0.8 }); } }); },
  onProduct: rim("255,255,255", 0.4, -1),
  drawText(c, st, ctx) { drawTitleBlock(c, st, ctx, { fill: "#ffffff", lh: 0.98, skew: -0.08, shadow: { color: "rgba(0,0,0,0.5)", dx: 0.025, dy: 0.04 }, subFont: (l) => (s) => `700 ${s}px ${F.cairo}`, subFill: "#f3f3f3", subScale: 0.28, subDy: 1.1 }); },
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "skew", { a: "255,255,255", text: "#111", glow: "255,255,255" }); },
  motion: mot(["whip", "push", "slideup"], SH("open", camP.whipIn(1.04), { text: textIn(0.1, 0.5) }), SH("hero", camP.driftDiag(1.08), { text: () => 1 }), SH("detail", camP.focus("focusA", 1.2, 1.9, 0.95), { text: () => 0 }), SH("close", camP.dutch(1.04, 0.015), { text: () => 1, cta: textIn(0, 0.3) }), SH("macro", camP.focus("focusC", 1.25, 1.8, 0.95), { text: () => 0 })),
});

/* 4) باستيل ناعم بقوس ودوائر زجاجية — عناية/أكواب/ديكور/هدايا */
const pastel = mk3({
  id: "pastel", label: "Soft Pastel Arch", textLum: 0.1, centerSmall: true,
  layouts(kind) { if (kind === "land") return [lay("pa-l", { cx: 0.3, baseY: 0.84, maxH: 0.7, maxW: 0.38 }, T(0.52, 0.4, 0.4, 0.26, "left"), { x: 0.73, y: 0.8 })]; return [lay("pa-a", { cx: 0.5, baseY: 0.78, maxH: 0.5, maxW: 0.6 }, T(0.5, 0.9, 0.84, 0.06, "center"), { x: 0.5, y: 0.955 }), lay("pa-b", { cx: 0.38, baseY: 0.8, maxH: 0.54, maxW: 0.5 }, T(0.93, 0.3, 0.42, 0.26, "right"), { x: 0.72, y: 0.92 })]; },
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.kufi}` : `600 ${s}px ${F.playfair}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), box, { max: W * 0.075, min: W * 0.038, maxLines: 2, lh: 1.08, spacing: 0 }); },
  titleText: (t) => t,
  layers(ctx) { const { mk, W, H, P, R } = ctx, k = kitOf(ctx), pc = popColor(k, ctx.traits), fy = R.baseY - H * 0.04, cx = R.x + R.w / 2;
    const bg = staticLayer(mk, W, H, (x) => { const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, hsl(pc.h, 55, 90)); g.addColorStop(1, hsl((pc.h + 30) % 360, 50, 82)); x.fillStyle = g; x.fillRect(0, 0, W, H); x.fillStyle = hsl((pc.h + 10) % 360, 45, 96, 0.9); x.beginPath(); x.moveTo(cx - W * 0.26, fy); x.lineTo(cx - W * 0.26, H * 0.32); x.arc(cx, H * 0.32, W * 0.26, Math.PI, 0); x.lineTo(cx + W * 0.26, fy); x.closePath(); x.fill(); x.fillStyle = hsl(pc.h, 40, 78, 0.7); x.beginPath(); x.arc(W * 0.14, H * 0.2, W * 0.09, 0, TAU); x.fill(); x.beginPath(); x.arc(W * 0.88, H * 0.62, W * 0.06, 0, TAU); x.fill(); x.fillStyle = hsl(pc.h, 30, 72, 0.9); x.fillRect(0, fy, W, H - fy); });
    return std(ctx, { bg, back: (c, st) => { c.save(); c.globalAlpha = 0.5 * st.light; c.fillStyle = "rgba(255,255,255,0.8)"; const dx = Math.sin(st.t * 0.4) * W * 0.01; c.beginPath(); c.arc(W * 0.8 + dx, H * 0.2, W * 0.07, 0, TAU); c.fill(); c.restore(); }, floor: (c) => { drawGroundShadow(mk, c, P, R, { lightDir: -1, k: 0.14, len: 0.8, strength: 0.5, softness: 1.7 }); contactAO(c, P, R, { strength: 0.6 }); } }); },
  onProduct: () => {},
  drawText(c, st, ctx) { drawTitleBlock(c, st, { ...ctx, sub: ctx.sub }, { fill: "#2a2430", lh: 1.08, subFont: (l) => (s) => `500 ${s}px ${F.cairo}`, subFill: "rgba(42,36,48,0.75)", subScale: 0.3, subDy: 1.15 }); },
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "ribbon", { a: "42,36,48", text: "#fff", glow: "42,36,48" }); },
  motion: mot(["iris", "push", "cross"], SH("open", camP.pullback(1.12, 1.0), { reveal: true, text: textIn(0.4, 0.9) }), SH("hero", camP.drift(1.04, 0.02, -0.02), { text: () => 1 }), SH("detail", camP.focus("focusB", 1.15, 1.65, 0.9), { text: () => 0 }), SH("close", camP.rise(1.0, 1.06), { text: () => 1, cta: textIn(0, 0.3) }), SH("macro", camP.focus("focusA", 1.2, 1.7, 0.9), { text: () => 0 })),
});

/* 5) عروض: أشعة شمس حمراء/ذهبية + عنوان قوي — لحملات الخصم */
const sale = mk3({
  id: "sale", label: "Promo Burst", textLum: 0.98, centerSmall: true,
  layouts(kind) { if (kind === "land") return [lay("sl-l", { cx: 0.7, baseY: 0.86, maxH: 0.7, maxW: 0.4 }, T(0.06, 0.38, 0.46, 0.3, "left"), { x: 0.27, y: 0.84 })]; return [lay("sl-a", { cx: 0.5, baseY: 0.84, maxH: 0.52, maxW: 0.74 }, T(0.5, 0.12, 0.9, 0.16, "center"), { x: 0.5, y: 0.94 }), lay("sl-b", { cx: 0.6, baseY: 0.82, maxH: 0.56, maxW: 0.62 }, T(0.06, 0.2, 0.44, 0.24, "left"), { x: 0.28, y: 0.92 })]; },
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.rakkas}` : `400 ${s}px ${F.anton}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), box, { max: W * 0.12, min: W * 0.05, maxLines: 2, lh: 1.0, spacing: 0 }); },
  layers(ctx) { const { mk, W, H, P, R } = ctx, fy = R.baseY - H * 0.04, cx = R.x + R.w / 2, cy = R.y + R.h * 0.5;
    const bg = staticLayer(mk, W, H, (x) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(W, H) * 0.7); g.addColorStop(0, "#ffb02e"); g.addColorStop(0.45, "#e5392a"); g.addColorStop(1, "#7c0f1a"); x.fillStyle = g; x.fillRect(0, 0, W, H); x.fillStyle = "rgba(0,0,0,0.25)"; x.fillRect(0, fy, W, H - fy); });
    return std(ctx, { bg, back: (c, st) => sunburst(c, cx, cy, W, H, st.t, { color: "255,235,170", alpha: 0.2 * st.light, n: 22, reach: 1.3 }), front: (c, st) => particles(mk, c, st.t, W, H, { n: 40, seed: 17, color: "255,230,140", rise: 0.05, size: [2, 6], alpha: [0.3, 0.9], twinkle: 2 }), floor: (c) => { drawGroundShadow(mk, c, P, R, { lightDir: 1, k: 0.14, len: 0.5, strength: 0.85, softness: 0.9 }); contactAO(c, P, R, { strength: 0.8 }); } }); },
  onProduct: rim("255,240,200", 0.4, 1),
  drawText(c, st, ctx) { drawTitleBlock(c, st, ctx, { fill: "#fff8e0", lh: 1.0, shadow: { color: "rgba(80,0,0,0.6)", dx: 0.03, dy: 0.05 }, subFont: (l) => (s) => `700 ${s}px ${F.cairo}`, subFill: "#fff1c4", subScale: 0.3, subDy: 1.1 }); },
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "skew", { a: "255,236,170", text: "#7c0f1a", glow: "255,236,170" }); },
  motion: mot(["push", "slideup", "whip"], SH("open", camP.whipIn(1.05), { text: textIn(0.1, 0.45) }), SH("hero", camP.dutch(1.06, 0.015), { text: () => 1 }), SH("detail", camP.focus("focusA", 1.18, 1.8, 0.95), { text: () => 1 }), SH("close", camP.drift(1.05, -0.02, 0.02), { text: () => 1, cta: textIn(0, 0.3) }), SH("macro", camP.focus("focusC", 1.2, 1.8, 0.95), { text: () => 1 })),
});

/* 6) كتالوج تقني: شبكة رمادية وخطوط قياس وتعليقات جانبية — إلكترونيات/أجهزة/أدوات */
const catalog = mk3({
  id: "catalog", label: "Tech Catalogue", textLum: 0.1, centerSmall: true,
  layouts(kind) { if (kind === "land") return [lay("ct-l", { cx: 0.62, baseY: 0.8, maxH: 0.6, maxW: 0.5 }, T(0.06, 0.34, 0.3, 0.3, "left"), { x: 0.2, y: 0.86 })]; return [lay("ct-a", { cx: 0.5, baseY: 0.72, maxH: 0.46, maxW: 0.64 }, T(0.07, 0.12, 0.7, 0.14, "left"), { x: 0.28, y: 0.93 }), lay("ct-b", { cx: 0.56, baseY: 0.76, maxH: 0.5, maxW: 0.6 }, T(0.93, 0.12, 0.7, 0.14, "right"), { x: 0.72, y: 0.93 })]; },
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.kufi}` : `700 ${s}px ${F.cairo}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), box, { max: W * 0.07, min: W * 0.036, maxLines: 2, lh: 1.05, spacing: l === "ar" ? 0 : 0.03 }); },
  layers(ctx) { const { mk, W, H, P, R } = ctx, fy = R.baseY - H * 0.04;
    const bg = staticLayer(mk, W, H, (x) => { const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#eef0f3"); g.addColorStop(1, "#cfd4db"); x.fillStyle = g; x.fillRect(0, 0, W, H); x.strokeStyle = "rgba(60,70,90,0.09)"; x.lineWidth = 1; const st = W / 24; for (let i = 0; i <= 24; i++) { x.beginPath(); x.moveTo(i * st, 0); x.lineTo(i * st, H); x.stroke(); } for (let j = 0; j <= H / st; j++) { x.beginPath(); x.moveTo(0, j * st); x.lineTo(W, j * st); x.stroke(); } });
    return std(ctx, { bg, back: (c, st) => { c.save(); c.globalAlpha = clamp(st.reveal) * st.light; c.strokeStyle = "rgba(30,60,120,0.75)"; c.fillStyle = "rgba(30,60,120,0.9)"; c.lineWidth = Math.max(1.5, W * 0.002); c.font = `600 ${W * 0.022}px ${F.cairo}`; const y = R.by1 + H * 0.025, x0 = R.bx0, x1 = R.bx1; c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.moveTo(x0, y - 8); c.lineTo(x0, y + 8); c.moveTo(x1, y - 8); c.lineTo(x1, y + 8); c.stroke(); const ym = R.by0 - H * 0.02; for (const [fx, fy2, dx, dy] of [[0.28, 0.3, -0.12, -0.04], [0.72, 0.62, 0.12, 0.04]]) { const px = R.x + R.w * fx, py = R.y + R.h * fy2; c.beginPath(); c.arc(px, py, W * 0.007, 0, TAU); c.fill(); c.beginPath(); c.moveTo(px, py); c.lineTo(px + W * dx, py + H * dy); c.lineTo(px + W * dx * 1.5, py + H * dy); c.stroke(); } c.restore(); },
      floor: (c) => { drawGroundShadow(mk, c, P, R, { lightDir: -1, k: 0.12, len: 0.7, strength: 0.5, softness: 1.5 }); contactAO(c, P, R, { strength: 0.6 }); } }); },
  onProduct: () => {},
  drawText(c, st, ctx) { drawTitleBlock(c, st, ctx, { fill: "#101828", lh: 1.05, subFont: (l) => (s) => `600 ${s}px ${F.cairo}`, subFill: "rgba(16,24,40,0.7)", subScale: 0.3, subDy: 1.15 }); },
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "brackets", { a: "30,60,120", text: "#ffffff", glow: "30,60,120" }); },
  motion: mot(["cross", "push", "iris"], SH("open", camP.rise(1.0, 1.08), { reveal: true, text: textIn(0.5, 0.95) }), SH("hero", camP.dutch(1.05, 0.012), { text: () => 1 }), SH("detail", camP.focus("focusA", 1.2, 1.9, 0.95), { text: () => 0 }), SH("close", camP.drift(1.04, 0.02, -0.02), { text: () => 1, cta: textIn(0, 0.3) }), SH("macro", camP.focus("focusB", 1.25, 1.8, 0.95), { text: () => 0 })),
});
/* ===== أطعمة ومشروبات: بيئات خاصة بها (بخار دافئ / انتعاش بارد) لا تشبه عرض العطور والإلكترونيات ===== */
const steamFx = (c, st, W, H, R, rgb, a) => { for (let i = 0; i < 5; i++) { const x0 = R.x + R.w * (0.3 + 0.1 * i), len = H * 0.26, n = 26; let px = x0, py = R.by0 + H * 0.01; for (let k = 1; k <= n; k++) { const f = k / n, x = x0 + Math.sin(f * 5 + st.t * 1.1 + i * 1.7) * W * 0.022 * (f + 0.3), y = R.by0 - f * len; c.save(); c.globalAlpha = a * (1 - f) * Math.min(1, f * 6) * st.light; c.strokeStyle = `rgb(${rgb})`; c.lineWidth = W * 0.02 * (0.6 + f); c.lineCap = "round"; c.shadowColor = `rgb(${rgb})`; c.shadowBlur = W * 0.02; c.beginPath(); c.moveTo(px, py); c.lineTo(x, y); c.stroke(); c.restore(); px = x; py = y; } } };
const steam = mk3({
  ...cafe, id: "steam", label: "Warm Steam", textLum: 0.97,
  layers(ctx) { const { mk, W, H, P, R } = ctx, fy = R.baseY - H * 0.06;
    const bg = staticLayer(mk, W, H, (x) => { const g = x.createRadialGradient(R.x + R.w / 2, R.y + R.h * 0.4, 0, R.x + R.w / 2, R.y + R.h * 0.4, Math.hypot(W, H) * 0.7); g.addColorStop(0, "#6b3b1c"); g.addColorStop(0.5, "#2c170b"); g.addColorStop(1, "#0c0603"); x.fillStyle = g; x.fillRect(0, 0, W, H); const f = x.createLinearGradient(0, fy, 0, H); f.addColorStop(0, "#5a3118"); f.addColorStop(1, "#1d0e05"); x.fillStyle = f; x.fillRect(0, fy, W, H - fy); fillTex(x, W, H, texOf(ctx, "wood-warm"), { scale: 1.2, alpha: 0.55, mode: "multiply", rect: [0, fy, W, H - fy] }); });
    return std(ctx, { bg, back: (c, st) => { const g = c.createRadialGradient(R.x + R.w / 2, R.y + R.h * 0.35, 0, R.x + R.w / 2, R.y + R.h * 0.35, W * 0.55); g.addColorStop(0, `rgba(255,170,70,${0.38 * st.light})`); g.addColorStop(1, "rgba(255,170,70,0)"); c.fillStyle = g; c.fillRect(0, 0, W, H); },
      front: (c, st) => { steamFx(c, st, W, H, R, "255,240,220", 0.16); particles(mk, c, st.t, W, H, { n: 18, seed: 9, color: "255,190,100", rise: 0.05, size: [1.2, 3], alpha: [0.2, 0.8], twinkle: 2 }); },
      floor: (c) => { drawGroundShadow(mk, c, P, R, { lightDir: -1, k: 0.18, len: 0.5, strength: 0.9, softness: 1.1 }); contactAO(c, P, R, { strength: 0.9 }); } }); },
  onProduct: rim("255,190,110", 0.4, 1),
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "ribbon", { a: "255,176,80", text: "#2a1406", glow: "255,176,80" }); },
  motion: mot(["glow", "iris", "cross"], SH("open", camP.rise(1.0, 1.08), { reveal: true, text: textIn(0.5, 0.95) }), SH("hero", camP.arc(1.04, 0.012), { text: () => 1 }), SH("detail", camP.focus("focusB", 1.15, 1.75, 0.9), { text: () => 0 }), SH("close", camP.pullback(1.1, 1.0), { text: () => 1, cta: textIn(0, 0.3) }), SH("macro", camP.focus("focusC", 1.2, 1.7, 0.9), { text: () => 0 })),
});
const fresh = mk3({
  ...cafe, id: "fresh", label: "Cool Fresh", textLum: 0.08, titleText: (t) => t,
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.kufi}` : `700 ${s}px ${F.cairo}`),
  layers(ctx) { const { mk, W, H, P, R } = ctx, k = kitOf(ctx), pc = popColor(k, ctx.traits), fy = R.baseY - H * 0.05;
    const bg = staticLayer(mk, W, H, (x) => { const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, hsl((pc.h + 170) % 360, 70, 88)); g.addColorStop(1, hsl((pc.h + 190) % 360, 65, 70)); x.fillStyle = g; x.fillRect(0, 0, W, H); const f = x.createLinearGradient(0, fy, 0, H); f.addColorStop(0, "rgba(255,255,255,0.75)"); f.addColorStop(1, "rgba(255,255,255,0.35)"); x.fillStyle = f; x.fillRect(0, fy, W, H - fy); x.fillStyle = hsl(pc.h, 80, 60, 0.9); x.beginPath(); x.arc(W * 0.84, H * 0.2, W * 0.16, 0, TAU); x.fill(); });
    const refl = buildReflection(mk, P, { depth: 0.4, strength: 0.45, blur: 1.2 });
    return std(ctx, { bg, back: (c, st) => { lightRays(c, W, H, { x: 0.85, y: -0.05, color: "255,255,255", alpha: 0.28 * st.light, spread: 0.5, t: st.t }); bokehFG(mk, c, st.t, W, H, { color: "255,255,255", n: 14, seed: 6, alpha: 0.5 * st.light, zone: "top" }); },
      front: (c, st) => particles(mk, c, st.t, W, H, { n: 26, seed: 21, color: "255,255,255", rise: -0.03, size: [2, 6], alpha: [0.35, 0.9], twinkle: 1.5 }),
      floor: (c, st) => { drawReflection(c, refl, P, R, 0.5 * clamp(st.reveal * st.light)); drawGroundShadow(mk, c, P, R, { lightDir: 1, k: 0.12, len: 0.5, strength: 0.45, softness: 1.4 }); contactAO(c, P, R, { strength: 0.55 }); } }); },
  onProduct: rim("255,255,255", 0.5, -1),
  drawText(c, st, ctx) { drawTitleBlock(c, st, ctx, { fill: "#0e3b44", lh: 1.05, subFont: (l) => (s) => `600 ${s}px ${F.cairo}`, subFill: "rgba(14,59,68,0.8)", subScale: 0.3, subDy: 1.15 }); },
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "skew", { a: "14,90,104", text: "#ffffff", glow: "14,90,104" }); },
  motion: mot(["split", "slideup", "cross"], SH("open", camP.craneDown(1.02), { reveal: true, text: textIn(0.4, 0.9) }), SH("hero", camP.parallax(1.03, 0.03), { text: () => 1 }), SH("detail", camP.focus("focusA", 1.15, 1.75, 0.9), { text: () => 0 }), SH("close", camP.tiltUp(1.02), { text: () => 1, cta: textIn(0, 0.3) }), SH("macro", camP.focus("focusC", 1.2, 1.7, 0.9), { text: () => 0 })),
});
export const DIRECTIONS3 = { marble, cafe, street, pastel, sale, catalog, steam, fresh };

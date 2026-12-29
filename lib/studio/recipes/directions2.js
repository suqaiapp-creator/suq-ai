/*
 * المخرج الفني — المرحلة 1: أنماط إضافية (8) بتكوينات/إضاءة/خطوط/مؤثرات وحركات مختلفة فعلاً.
 * كل نمط = بيانات + طبقات (لا صور جاهزة). المنتج الأصلي لا يُغيَّر: فقط موضعه/حجمه/إضاءة محيطه.
 */
import { _H } from "./directions.js";
import { popColor } from "./intel.js";
import { clamp, TAU, softFill, buildReflection, drawReflection, buildRim, drawRim, glint, hazeBand, particles, speedLines, lightTrails, ringsOptical, fitBox, rr, vgrad, perspectiveGrid, hudBrackets, spotCone, ghostTitle, lightRays, lensFlare, bokehFG, sunburst } from "./fx.js";
import { F, staticLayer, T, ctaDraw, drawTitleBlock, camP, SH, textIn } from "./recipes.js";

const { texOf, kitOf, kitFx2, softbox, fillTex, base, lay, palette, scrim, titleFill, drawGroundShadow, contactAO } = _H;
const palK = (o) => ({ ...palette(o.kit || kitOf({})), vignette: 0.45 });
const arEn = (l, a, e) => (l === "ar" ? a : e);
const mkStyle = (o) => ({ ...base, textLum: 0.9, titleText: (t, l) => (l === "ar" ? t : t.toUpperCase()), palette: (t, v, n, opts) => ({ ...palK(opts), vignette: 0.5 }), ...o });
const rimOn = (col, a = 0.4, side = -1) => (c, st, ctx) => { const { mk, P, R } = ctx, K = (ctx.cache ||= {}); K.r ||= buildRim(mk, P, R, { color: col(ctx), side, width: 0.01 }); drawRim(c, K.r, R, a * st.light); };
const rgbOf = (h, s, l) => { h = ((h % 360) + 360) % 360; s /= 100; l /= 100; const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); return [f(0), f(8), f(4)].map((v) => Math.round(v * 255)).join(","); };
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${Math.max(2, Math.min(97, l))}%,${a})`;
const sweepG = (ctx, col, a = 0.22) => (c, st) => { const { mk, P, R } = ctx; glint(mk, c, P, R, st.sweep, { color: col, width: 0.05, strength: a, lum: ctx.traits.lum, cap: 0.26 }); };
const stdLayers = (ctx, { bg, back, front, floor }) => {
  const { mk, P, R } = ctx;
  return [
    { id: "bg", depth: 0.4, tags: ["bg"], draw: (c, st) => { c.globalAlpha = 0.3 + 0.7 * st.light; bg.draw(c); c.globalAlpha = 1; } },
    ...(back ? [{ id: "back", depth: 0.65, tags: ["bg"], draw: back }] : []),
    { id: "floor", depth: 1, draw: floor || ((c, st) => { drawGroundShadow(mk, c, P, R, { lightDir: 1, k: 0.14, len: 0.5, strength: 0.8, softness: 1 }); contactAO(c, P, R, { strength: 0.85 }); }) },
    { id: "product", depth: 1 },
    ...(front ? [{ id: "front", depth: 1.2, draw: front }] : []),
  ];
};
const solidDetail = _H.commonDetail;

/* ---------- 1) ضوء نهار طبيعي (نافذة + طاولة): مأكولات/مقاهي/ديكور ---------- */
const sunlit = mkStyle({
  centerSmall: true, id: "sunlit", label: "Natural Daylight", textLum: 0.1,
  layouts(kind) {
    if (kind === "tall") return [lay("sunlit-a", { cx: 0.5, baseY: 0.8, maxH: 0.5, maxW: 0.8 }, T(0.08, 0.13, 0.84, 0.12, "left"), { x: 0.5, y: 0.935 }), lay("sunlit-b", { cx: 0.62, baseY: 0.82, maxH: 0.56, maxW: 0.7 }, T(0.08, 0.1, 0.5, 0.2, "left"), { x: 0.5, y: 0.935 })];
    if (kind === "land") return [lay("sunlit-l", { cx: 0.7, baseY: 0.86, maxH: 0.72, maxW: 0.4 }, T(0.07, 0.34, 0.44, 0.3, "left"), { x: 0.27, y: 0.82 }, 1)];
    return [lay("sunlit-a", { cx: 0.62, baseY: 0.8, maxH: 0.62, maxW: 0.66 }, T(0.07, 0.17, 0.5, 0.2, "left"), { x: 0.3, y: 0.935 }, 1), lay("sunlit-b", { cx: 0.5, baseY: 0.8, maxH: 0.6, maxW: 0.76 }, T(0.08, 0.13, 0.84, 0.12, "left"), { x: 0.5, y: 0.935 })];
  },
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.serifAr}` : `600 ${s}px ${F.serifEn}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), box, { max: W * 0.095, min: W * 0.045, maxLines: 2, lh: 1.05, spacing: l === "ar" ? 0 : 0.06 }); },
  titleText: (t, l) => t,
  layers(ctx) {
    const { mk, W, H, P, R } = ctx, k = kitOf(ctx), fy = R.baseY - H * 0.07, cx = R.x + R.w * 0.5;
    const bg = staticLayer(mk, W, H, (x) => {
      const g = x.createLinearGradient(0, 0, 0, fy); g.addColorStop(0, "#efe2cd"); g.addColorStop(1, "#d9c2a0"); x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.fillStyle = "rgba(120,80,45,0.10)"; x.fillRect(0, fy - H * 0.2, W, H * 0.2); // رف خلفي ناعم
      const fl = x.createLinearGradient(0, fy, 0, H); fl.addColorStop(0, "#a07048"); fl.addColorStop(1, "#5b3a22"); x.fillStyle = fl; x.fillRect(0, fy, W, H - fy);
      fillTex(x, W, H, texOf(ctx, "wood-warm"), { scale: 1.1, alpha: 0.55, mode: "multiply", rect: [0, fy, W, H - fy] });
      x.fillStyle = "rgba(255,240,210,0.5)"; x.fillRect(0, fy - 1, W, Math.max(2, H * 0.002));
    });
    const win = (c, st) => { // بقع ضوء نافذة بإطار متحرك ببطء + ظل ورقة نبات
      c.save(); c.globalCompositeOperation = "multiply"; c.fillStyle = "rgba(90,60,30,0.28)"; c.fillRect(0, 0, W, H); c.restore();
      const sh = Math.sin(st.t * 0.25) * W * 0.05, a = 0.5 * st.light; c.save(); c.globalCompositeOperation = "screen"; c.translate(sh, 0); c.transform(1, 0, -0.35, 1, 0, 0);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x0 = W * (0.12 + i * 0.36), y0 = H * (0.02 + j * 0.34); const g = c.createLinearGradient(x0, y0, x0 + W * 0.3, y0 + H * 0.3); g.addColorStop(0, `rgba(255,236,190,${a})`); g.addColorStop(1, `rgba(255,220,160,${a * 0.2})`); c.fillStyle = g; c.fillRect(x0, y0, W * 0.3, H * 0.3); }
      c.restore();
    };
    return stdLayers(ctx, { bg, back: (c, st) => { win(c, st); kitFx2(ctx, c, st, "back", { noLeaves: true }); }, front: (c, st) => { kitFx2(ctx, c, st, "front"); hazeBand(mk, c, st.t, W, H, R.baseY, { color: "255,240,210", alpha: 0.05 * st.light, n: 3, seed: 5 }); },
      floor: (c) => { drawGroundShadow(mk, c, P, R, { lightDir: -1, k: 0.2, len: 0.7, strength: 0.7, softness: 1.3 }); contactAO(c, P, R, { strength: 0.8 }); } });
  },
  onProduct: rimOn(() => "255,235,200", 0.3, 1),
  drawText(c, st, ctx) { drawTitleBlock(c, st, ctx, { fill: "#2a1a0e", lh: 1.05, subFont: (l) => (s) => `500 ${s}px ${F.uiAr}`, subFill: "rgba(42,26,14,0.8)", subScale: 0.3, subDy: 1.15 }); },
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "ribbon", { a: "42,26,14", text: "#fff3dc", glow: "42,26,14" }); },
  motion: [{ trans: ["slideup", "cross", "iris"], shots: [
    SH("open", camP.rise(1.0, 1.1), { reveal: true, text: textIn(0.5, 0.95) }),
    SH("hero", camP.drift(1.06, -0.03, 0.01), { text: () => 1 }),
    SH("detail", camP.focus("focusB", 1.15, 1.7, 0.9), { text: () => 0 }),
    SH("close", camP.drift(1.05, 0.02, -0.01), { text: () => 1, cta: textIn(0, 0.3) })],
    extra: [SH("macro", camP.focus("focusC", 1.2, 1.7, 0.9), { text: () => 0 })] }],
});

/* ---------- 2) لوحة إعلانية: عنوان ضخم خلف المنتج على لون صريح ---------- */
const billboard = mkStyle({
  centerSmall: true, wcap: { tall: 0.88, port: 0.9 }, id: "billboard", label: "Giant Type Poster", textLum: 0.97,
  layouts(kind) {
    if (kind === "tall") return [lay("bb-a", { cx: 0.5, baseY: 0.84, maxH: 0.5, maxW: 0.84 }, T(0.5, 0.3, 0.92, 0.2, "center"), { x: 0.5, y: 0.94 })];
    if (kind === "land") return [lay("bb-l", { cx: 0.5, baseY: 0.88, maxH: 0.66, maxW: 0.42 }, T(0.5, 0.34, 0.9, 0.3, "center"), { x: 0.5, y: 0.93 })];
    return [lay("bb-a", { cx: 0.5, baseY: 0.84, maxH: 0.54, maxW: 0.78 }, T(0.5, 0.3, 0.94, 0.2, "center"), { x: 0.5, y: 0.94 })];
  },
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.foodAr}` : `800 ${s}px ${F.foodEn}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), { w: box.w * 0.9, h: box.h * 1.1 }, { max: W * 0.17, min: W * 0.045, maxLines: 1, lh: 1.0, spacing: 0 }); },
  textBox: () => ({ x0: 0, x1: 0, y0: 0, y1: 0 }), // العنوان خلف المنتج عمداً: لا يُحسب تداخلاً
  layers(ctx) {
    const { mk, W, H, P, R, fit, L, ar } = ctx, k = kitOf(ctx), pc = popColor(k, ctx.traits), fy = R.baseY - H * 0.05, cx = R.x + R.w * 0.5;
    const bg = staticLayer(mk, W, H, (x) => {
      const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, hsl(pc.h, pc.s, pc.l + 6)); g.addColorStop(1, hsl((pc.h + 18) % 360, pc.s, pc.l - 16)); x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.fillStyle = hsl(pc.h, pc.s - 10, pc.l + 22, 0.35); x.beginPath(); x.moveTo(-W * 0.1, H * 0.72); x.lineTo(W * 1.1, H * 0.5); x.lineTo(W * 1.1, H * 1.1); x.lineTo(-W * 0.1, H * 1.1); x.fill(); // شريحة قطرية
    });
    const big = (c, st) => { // عنوان ضخم يتحرك ببطء خلف المنتج
      const a = clamp(st.textA); if (a < 0.01) return; const s = fit.size, y = H * L.text.y + s * 0.35, dx = Math.sin(st.t * 0.4) * W * 0.02; c.save(); c.globalAlpha = a * 0.95; c.direction = ar ? "rtl" : "ltr"; c.textAlign = "center"; c.textBaseline = "alphabetic"; c.font = fit.font;
      c.fillStyle = "rgba(255,255,255,0.92)"; c.strokeStyle = "rgba(0,0,0,0.12)"; c.lineWidth = W * 0.004; const y0 = y - (fit.lines.length - 1) * s * 0.5; fit.lines.forEach((ln, i) => { c.fillText(ln, W / 2 + dx, y0 + i * s * 0.98); c.strokeText(ln, W / 2 + dx, y0 + i * s * 0.98); }); c.restore();
    };
    return stdLayers(ctx, { bg, back: big, front: (c, st) => speedLines(c, W, H, st.t, { y0: 0.55, y1: 0.95, n: 8, color: "255,255,255", alpha: 0.18 * st.light, seed: 8, dir: 1 }),
      floor: (c) => { drawGroundShadow(mk, c, P, R, { lightDir: 1, k: 0.18, len: 0.6, strength: 0.7, softness: 0.9 }); contactAO(c, P, R, { strength: 0.8 }); } });
  },
  onProduct: rimOn(() => "255,255,255", 0.3),
  drawText() {}, // العنوان يُرسم في طبقة الخلفية
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "skew", { a: "255,255,255", text: "#16120d", glow: "0,0,0" }); },
  motion: [{ trans: ["whip", "glow", "slideup"], shots: [
    SH("open", camP.whipIn(1.02), { reveal: false, text: textIn(0.1, 0.5) }),
    SH("hero", camP.dutch(1.05, 0.018), { text: () => 1 }),
    SH("detail", camP.focus("focusA", 1.15, 1.85, 0.9), { text: () => 1 }),
    SH("close", camP.drift(1.04, -0.02, -0.01), { text: () => 1, cta: textIn(0, 0.3) })],
    extra: [SH("macro", camP.focus("focusC", 1.2, 1.8, 0.9), { text: () => 1 })] }],
});
const this_t = (ctx) => ctx.fit.lines.join(" ");

/* ---------- 3) تقنية نيون (شبكة منظورية + HUD) ---------- */
const neontech = mkStyle({
  centerSmall: true, wcap: { tall: 0.88, port: 0.9 }, id: "neontech", label: "Neon Tech", textLum: 0.95,
  layouts(kind) {
    if (kind === "tall") return [lay("nt-a", { cx: 0.5, baseY: 0.74, maxH: 0.5, maxW: 0.8 }, T(0.5, 0.88, 0.86, 0.06, "center"), { x: 0.5, y: 0.945 })];
    if (kind === "land") return [lay("nt-l", { cx: 0.3, baseY: 0.84, maxH: 0.72, maxW: 0.4 }, T(0.52, 0.4, 0.42, 0.26, "left"), { x: 0.73, y: 0.8 }, 0)];
    return [lay("nt-a", { cx: 0.5, baseY: 0.72, maxH: 0.6, maxW: 0.74 }, T(0.5, 0.875, 0.86, 0.07, "center"), { x: 0.5, y: 0.95 }), lay("nt-c", { cx: 0.64, baseY: 0.74, maxH: 0.6, maxW: 0.52 }, T(0.06, 0.28, 0.38, 0.24, "left"), { x: 0.26, y: 0.9 })];
  },
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.techAr}` : `700 ${s}px ${F.orbitron}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), box, { max: W * 0.07, min: W * 0.034, maxLines: 1, lh: 1.1, spacing: l === "ar" ? 0 : 0.08 }); },
  palette: () => ({ accent: "90,210,255", c1: "90,210,255", cream: "220,240,255", vignette: 0.6 }),
  layers(ctx) {
    const { mk, W, H, P, R } = ctx, fy = R.baseY - H * 0.05, cx = R.x + R.w * 0.5, midY = R.y + R.h * 0.5, refl = buildReflection(mk, P, { depth: 0.5, strength: 0.7, blur: 1.1 });
    const bg = staticLayer(mk, W, H, (x) => {
      const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#02040c"); g.addColorStop(0.7, "#071a33"); g.addColorStop(1, "#050a16"); x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.save(); x.globalCompositeOperation = "lighter"; softbox(x, cx, midY, W * 0.5, H * 0.4, "40,140,255", 0.45); softbox(x, cx + W * 0.3, midY - H * 0.1, W * 0.3, H * 0.25, "190,70,255", 0.25); x.restore();
    });
    return stdLayers(ctx, { bg,
      back: (c, st) => { perspectiveGrid(c, W, H, fy, { color: "rgba(80,170,255,0.42)", t: st.t, lines: 16, speed: 0.14 }); ringsOptical(c, W, H, cx, midY, st.t, { color: "90,210,255", n: 4, alpha: 0.22 * st.light }); },
      front: (c, st) => { hudBrackets(c, R, st.t, { color: "120,220,255", alpha: 0.55 * st.light }); particles(mk, c, st.t, W, H, { n: 22, seed: 4, color: "130,210,255", rise: 0.02, size: [1, 2.6], alpha: [0.15, 0.7], twinkle: 2 }); },
      floor: (c, st) => { drawReflection(c, refl, P, R, 0.8 * clamp(st.reveal * st.light)); drawGroundShadow(mk, c, P, R, { lightDir: 1, k: 0.1, len: 0.3, strength: 0.7, softness: 1 }); } });
  },
  onProduct: rimOn(() => "90,210,255", 0.55),
  drawText(c, st, ctx) { drawTitleBlock(c, st, { ...ctx, sub: "" }, { fill: "#eaf6ff", glow: "rgba(90,210,255,0.7)", glowBlur: 0.35, lh: 1.1 }); },
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "brackets", { a: "90,210,255", text: "#04121f", glow: "90,210,255" }); },
  motion: [{ trans: ["glow", "whip", "iris"], shots: [
    SH("open", camP.rise(1.0, 1.12), { reveal: true, text: textIn(0.6, 1) }),
    SH("hero", camP.dutch(1.08, -0.02), { text: () => 1, sweep: (u) => clamp((u - 0.1) / 0.7) }),
    SH("detail", camP.focus("focusA", 1.2, 1.9, 0.95), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) }),
    SH("close", camP.drift(1.06, 0.025, 0.01), { text: () => 1, cta: textIn(0, 0.3) })],
    extra: [SH("macro", camP.focus("focusB", 1.25, 1.8, 0.95), { text: () => 0 })] }],
});

/* ---------- 4) فخامة بإضاءة مسلّطة وقاعدة (عطور/مجوهرات/ساعات) ---------- */
const luxespot = mkStyle({
  id: "luxespot", label: "Spotlight Pedestal", textLum: 0.92,
  layouts(kind) {
    if (kind === "tall") return [lay("ls-a", { cx: 0.5, baseY: 0.66, maxH: 0.46, maxW: 0.7 }, T(0.5, 0.86, 0.8, 0.05, "center"), { x: 0.5, y: 0.945 }), lay("ls-b", { cx: 0.5, baseY: 0.72, maxH: 0.5, maxW: 0.7 }, T(0.5, 0.1, 0.8, 0.06, "center"), { x: 0.5, y: 0.935 }), lay("ls-c", { cx: 0.6, baseY: 0.74, maxH: 0.5, maxW: 0.62 }, T(0.07, 0.14, 0.5, 0.14, "left"), { x: 0.3, y: 0.935 })];
    if (kind === "land") return [lay("ls-l", { cx: 0.5, baseY: 0.78, maxH: 0.6, maxW: 0.4 }, T(0.06, 0.5, 0.26, 0.3, "left"), { x: 0.82, y: 0.88 }, 1)];
    return [lay("ls-a", { cx: 0.5, baseY: 0.7, maxH: 0.5, maxW: 0.66 }, T(0.5, 0.88, 0.8, 0.06, "center"), { x: 0.5, y: 0.95 }), lay("ls-c", { cx: 0.64, baseY: 0.74, maxH: 0.56, maxW: 0.5 }, T(0.07, 0.3, 0.38, 0.26, "left"), { x: 0.27, y: 0.9 })];
  },
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.serifAr}` : `500 ${s}px ${F.serifEn}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), box, { max: W * 0.075, min: W * 0.035, maxLines: 1, lh: 1.1, spacing: l === "ar" ? 0 : 0.2 }); },
  layers(ctx) {
    const { mk, W, H, P, R } = ctx, k = kitOf(ctx), cx = R.x + R.w * 0.5, midY = R.y + R.h * 0.5, fy = R.baseY, refl = buildReflection(mk, P, { depth: 0.4, strength: 0.5, blur: 1.6 });
    const bg = staticLayer(mk, W, H, (x) => {
      x.fillStyle = "#030303"; x.fillRect(0, 0, W, H); x.save(); x.globalCompositeOperation = "lighter"; softbox(x, cx, R.y - H * 0.02, W * 0.55, H * 0.5, k.key, 0.4); x.restore();
      const d = x.createLinearGradient(0, fy, 0, H); d.addColorStop(0, "#14100c"); d.addColorStop(1, "#050403"); x.fillStyle = d; x.fillRect(0, fy, W, H - fy);
      // قاعدة (بوديوم) أسطوانية تحت المنتج
      const pw = R.w * 1.5, ph = H * 0.06; x.fillStyle = "#1c1611"; x.beginPath(); x.ellipse(cx, fy + ph, pw / 2, ph * 0.5, 0, 0, TAU); x.fill(); x.fillStyle = "#2a2118"; x.beginPath(); x.ellipse(cx, fy + 2, pw / 2, ph * 0.5, 0, 0, TAU); x.fill(); x.strokeStyle = `rgba(${k.accent},0.7)`; x.lineWidth = Math.max(2, W * 0.002); x.beginPath(); x.ellipse(cx, fy + 2, pw / 2, ph * 0.5, 0, 0, TAU); x.stroke();
    });
    return stdLayers(ctx, { bg,
      back: (c, st) => { spotCone(c, cx, W, H, { color: k.key, alpha: 0.2 * st.light, top: 0.05, bot: 0.55, y1: R.baseY / H }); lightRays(c, W, H, { x: cx / W, y: -0.05, color: k.key, alpha: 0.09 * st.light, spread: 0.35 }); },
      front: (c, st) => { particles(mk, c, st.t, W, H, { n: 38, seed: 21, color: k.accent, rise: -0.006, sway: 0.01, size: [1, 3], alpha: [0.1, 0.8], twinkle: 3, area: [0.2, 0.1, 0.6, 0.75] }); kitFx2(ctx, c, st, "front"); },
      floor: (c, st) => { drawReflection(c, refl, P, R, 0.6 * clamp(st.reveal * st.light)); contactAO(c, P, R, { strength: 0.9 }); } });
  },
  onProduct(c, st, ctx) { const k = kitOf(ctx); rimOn(() => k.key, 0.45)(c, st, ctx); sweepG(ctx, k.key, 0.3)(c, st); },
  drawText(c, st, ctx) { const k = kitOf(ctx); drawTitleBlock(c, st, { ...ctx, sub: "" }, { fill: titleFill(k), glow: `rgba(${k.accent},0.25)`, glowBlur: 0.2, lh: 1.1 }); },
  drawCta(c, st, ctx) { const k = kitOf(ctx); ctaDraw(c, st, ctx, "lines", { a: k.accent, text: "#1c1208", glow: k.accent }); },
  motion: [{ trans: ["dip", "iris", "cross"], shots: [
    SH("open", camP.pullback(1.35, 1.0), { reveal: true, text: textIn(0.7, 1) }),
    SH("hero", camP.orbit(1.05, 1.1, 0.02), { text: () => 1, sweep: (u) => clamp((u - 0.1) / 0.7) }),
    SH("detail", camP.focusPan("focusA", "focusC", 1.5), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) }),
    SH("close", camP.rise(1.02, 1.07), { text: () => 1, cta: textIn(0, 0.3), sweep: (u) => (u > 0.2 && u < 0.7 ? (u - 0.2) / 0.5 : -1) })],
    extra: [SH("macro", camP.focus("focusB", 1.25, 1.85, 0.95), { text: () => 0 })] }],
});

/* ---------- 5) تقسيم لوني حديث (تجاري/أزياء/تجميل) ---------- */
const splitcolor = mkStyle({
  centerSmall: true, wcap: { tall: 0.88, port: 0.9 }, id: "splitcolor", label: "Split Colour Commercial", textLum: 0.1,
  layouts(kind) {
    if (kind === "tall") return [lay("sp-a", { cx: 0.5, baseY: 0.8, maxH: 0.54, maxW: 0.8 }, T(0.08, 0.1, 0.5, 0.18, "left"), { x: 0.5, y: 0.935 }), lay("sp-b", { cx: 0.5, baseY: 0.78, maxH: 0.5, maxW: 0.78 }, T(0.92, 0.88, 0.84, 0.07, "right"), { x: 0.5, y: 0.945 })];
    if (kind === "land") return [lay("sp-l", { cx: 0.5, baseY: 0.86, maxH: 0.74, maxW: 0.4 }, T(0.06, 0.36, 0.32, 0.3, "left"), { x: 0.82, y: 0.82 }, 1)];
    return [lay("sp-a", { cx: 0.5, baseY: 0.8, maxH: 0.6, maxW: 0.76 }, T(0.07, 0.13, 0.5, 0.18, "left"), { x: 0.5, y: 0.935 }, 1), lay("sp-c", { cx: 0.36, baseY: 0.8, maxH: 0.6, maxW: 0.5 }, T(0.93, 0.3, 0.4, 0.22, "right"), { x: 0.72, y: 0.9 }, 1)];
  },
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.techAr}` : `800 ${s}px ${F.techEn}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), box, { max: W * 0.09, min: W * 0.04, maxLines: 2, lh: 1.0, spacing: 0 }); },
  layers(ctx) {
    const { mk, W, H, P, R } = ctx, k = kitOf(ctx), pc = popColor(k, ctx.traits), cx = R.x + R.w * 0.5, fy = R.baseY - H * 0.04;
    const bg = staticLayer(mk, W, H, (x) => {
      x.fillStyle = hsl(pc.h, 22, 91); x.fillRect(0, 0, W, H); x.fillStyle = hsl(pc.h, pc.s, pc.l); x.beginPath(); x.moveTo(W * 0.42, 0); x.lineTo(W, 0); x.lineTo(W, H); x.lineTo(W * 0.14, H); x.closePath(); x.fill();
      x.fillStyle = hsl(pc.h, pc.s - 8, pc.l - 14, 0.5); x.beginPath(); x.arc(W * 0.8, H * 0.2, W * 0.12, 0, TAU); x.fill();
      x.fillStyle = "rgba(0,0,0,0.08)"; x.fillRect(0, fy, W, H - fy);
    });
    return stdLayers(ctx, { bg, front: (c, st) => particles(mk, c, st.t, W, H, { n: 14, seed: 9, color: "255,255,255", rise: 0.01, size: [2, 5], alpha: [0.2, 0.6], bokeh: 0.5 }),
      floor: (c) => { drawGroundShadow(mk, c, P, R, { lightDir: -1, k: 0.22, len: 0.75, strength: 0.6, softness: 1.2 }); contactAO(c, P, R, { strength: 0.7 }); } });
  },
  onProduct: rimOn(() => "255,255,255", 0.3, 1),
  drawText(c, st, ctx) { drawTitleBlock(c, st, ctx, { fill: "#171210", lh: 1.0, subFont: (l) => (s) => `600 ${s}px ${F.ui}`, subFill: "rgba(23,18,16,0.8)", subScale: 0.28, subDy: 1.15, subSpacing: 0.1 }); },
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "skew", { a: "23,18,16", text: "#fff", glow: "0,0,0" }); },
  motion: [{ trans: ["push", "slideup", "glow"], shots: [
    SH("open", camP.drift(1.08, -0.04, 0), { text: textIn(0.2, 0.6), reveal: true }),
    SH("hero", camP.dutch(1.04, 0.015), { text: () => 1 }),
    SH("detail", camP.focus("focusB", 1.15, 1.75, 0.9), { text: () => 1 }),
    SH("close", camP.rise(1.0, 1.06), { text: () => 1, cta: textIn(0, 0.3) })],
    extra: [SH("macro", camP.focus("focusC", 1.2, 1.7, 0.9), { text: () => 1 })] }],
});

/* ---------- 6) حركة وطاقة (أحذية/رياضة): ألوان حادة + خطوط سرعة + أثر ضوئي ---------- */
const dynamic = mkStyle({
  centerSmall: true, wcap: { tall: 0.88, port: 0.9 }, id: "dynamic", label: "Energy / Motion", textLum: 0.98,
  layouts(kind) {
    if (kind === "tall") return [lay("dy-a", { cx: 0.54, baseY: 0.78, maxH: 0.46, maxW: 0.9 }, T(0.07, 0.14, 0.86, 0.14, "left"), { x: 0.5, y: 0.935 })];
    if (kind === "land") return [lay("dy-l", { cx: 0.66, baseY: 0.84, maxH: 0.7, maxW: 0.46 }, T(0.06, 0.4, 0.42, 0.3, "left"), { x: 0.26, y: 0.8 }, 1)];
    return [lay("dy-a", { cx: 0.54, baseY: 0.78, maxH: 0.56, maxW: 0.86 }, T(0.07, 0.15, 0.86, 0.14, "left"), { x: 0.5, y: 0.935 })];
  },
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.foodAr}` : `800 ${s}px ${F.foodEn}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), box, { max: W * 0.12, min: W * 0.05, maxLines: 2, lh: 0.98, spacing: 0 }); },
  layers(ctx) {
    const { mk, W, H, P, R } = ctx, k = kitOf(ctx), pc = popColor(k, ctx.traits), cx = R.x + R.w * 0.5, fy = R.baseY - H * 0.04;
    const bg = staticLayer(mk, W, H, (x) => {
      const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#0a0a0f"); g.addColorStop(1, "#16121a"); x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.fillStyle = hsl(pc.h, 85, 52, 0.95); x.beginPath(); x.moveTo(-W * 0.1, H * 0.62); x.lineTo(W * 1.1, H * 0.34); x.lineTo(W * 1.1, H * 0.5); x.lineTo(-W * 0.1, H * 0.78); x.closePath(); x.fill();
      x.fillStyle = hsl((pc.h + 40) % 360, 85, 60, 0.9); x.beginPath(); x.moveTo(-W * 0.1, H * 0.8); x.lineTo(W * 1.1, H * 0.54); x.lineTo(W * 1.1, H * 0.58); x.lineTo(-W * 0.1, H * 0.84); x.closePath(); x.fill();
      const f = x.createLinearGradient(0, fy, 0, H); f.addColorStop(0, "#1a161d"); f.addColorStop(1, "#08070a"); x.fillStyle = f; x.fillRect(0, fy, W, H - fy);
    });
    return stdLayers(ctx, { bg, back: (c, st) => { speedLines(c, W, H, st.t, { y0: 0.2, y1: 0.8, n: 22, color: rgbOf(pc.h, 90, 70), alpha: 0.35 * st.light, seed: 3, dir: 1 }); lightTrails(c, st.t, W, H, { cy: (R.y + R.h * 0.6) / H, colors: [`hsl(${pc.h},95%,60%)`, "#fff", `hsl(${(pc.h + 40) % 360},95%,62%)`], count: 4, amp: 0.04, speed: 0.6, glow: st.light, alpha: 0.55 * st.light, seed: 5, tilt: -0.12 }); },
      front: (c, st) => particles(mk, c, st.t, W, H, { n: 26, seed: 7, color: "255,255,255", rise: 0.03, size: [1, 3], alpha: [0.1, 0.6] }),
      floor: (c) => { drawGroundShadow(mk, c, P, R, { lightDir: 1, k: 0.16, len: 0.6, strength: 0.9, softness: 0.8 }); contactAO(c, P, R, { strength: 0.7 }); } });
  },
  onProduct: rimOn(() => "255,255,255", 0.45),
  drawText(c, st, ctx) { drawTitleBlock(c, st, ctx, { fill: "#ffffff", lh: 0.98, skew: -0.12, shadow: { color: "rgba(0,0,0,0.5)", dx: 0.03, dy: 0.04 }, subFont: (l) => (s) => `700 ${s}px ${F.ui}`, subFill: "#ffe", subScale: 0.28, subDy: 1.1 }); },
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "skew", { a: "255,255,255", text: "#111", glow: "255,255,255" }); },
  motion: [{ trans: ["whip", "glow", "push"], shots: [
    SH("open", camP.whipIn(1.04), { text: textIn(0.1, 0.45) }),
    SH("hero", camP.driftDiag(1.1), { text: () => 1 }),
    SH("detail", camP.focus("focusA", 1.2, 1.95, 0.95), { text: () => 0 }),
    SH("close", camP.dutch(1.05, -0.02), { text: () => 1, cta: textIn(0, 0.3) })],
    extra: [SH("macro", camP.focus("focusC", 1.25, 1.85, 0.95), { text: () => 0 })] }],
});

/* ---------- 7) بساطة نقية (ورقة فاتحة + مساحة بيضاء + ظل طويل ناعم) ---------- */
const minimal = mkStyle({
  centerSmall: true, id: "minimal", label: "Clean Minimal", textLum: 0.08,
  layouts(kind) {
    if (kind === "tall") return [lay("mn-a", { cx: 0.5, baseY: 0.74, maxH: 0.46, maxW: 0.7 }, T(0.5, 0.86, 0.8, 0.06, "center"), { x: 0.5, y: 0.945 }), lay("mn-b", { cx: 0.5, baseY: 0.8, maxH: 0.52, maxW: 0.72 }, T(0.5, 0.1, 0.8, 0.06, "center"), { x: 0.5, y: 0.935 })];
    if (kind === "land") return [lay("mn-l", { cx: 0.28, baseY: 0.82, maxH: 0.6, maxW: 0.36 }, T(0.56, 0.44, 0.38, 0.26, "left"), { x: 0.74, y: 0.76 }, 0)];
    return [lay("mn-a", { cx: 0.5, baseY: 0.72, maxH: 0.5, maxW: 0.64 }, T(0.5, 0.88, 0.8, 0.06, "center"), { x: 0.5, y: 0.95 }), lay("mn-c", { cx: 0.64, baseY: 0.76, maxH: 0.56, maxW: 0.5 }, T(0.07, 0.3, 0.36, 0.2, "left"), { x: 0.27, y: 0.9 })];
  },
  titleFont: (l) => (s) => (l === "ar" ? `500 ${s}px ${F.uiAr}` : `400 ${s}px ${F.ui}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), box, { max: W * 0.06, min: W * 0.032, maxLines: 1, lh: 1.1, spacing: l === "ar" ? 0 : 0.22 }); },
  layers(ctx) {
    const { mk, W, H, P, R } = ctx, k = kitOf(ctx), pap = k.paper || "hsl(40,22%,92%)", fy = R.baseY - H * 0.03;
    const bg = staticLayer(mk, W, H, (x) => { x.fillStyle = typeof pap === "string" ? pap : "#eee8de"; x.fillRect(0, 0, W, H); const g = x.createLinearGradient(0, fy, 0, H); g.addColorStop(0, "rgba(0,0,0,0.0)"); g.addColorStop(1, "rgba(0,0,0,0.1)"); x.fillStyle = g; x.fillRect(0, fy, W, H - fy); softbox(x, W * 0.3, H * 0.2, W * 0.6, H * 0.4, "255,255,255", 0.7); });
    return stdLayers(ctx, { bg, back: (c, st) => { c.save(); c.globalAlpha = 0.08 * st.light; c.fillStyle = "#000"; c.beginPath(); c.arc(W * 0.5 + Math.sin(st.t * 0.3) * W * 0.02, R.y + R.h * 0.5, Math.max(R.w, R.h) * 0.62, 0, TAU); c.fill(); c.restore(); },
      floor: (c) => { drawGroundShadow(mk, c, P, R, { lightDir: -1, k: 0.12, len: 0.9, strength: 0.45, softness: 1.8 }); contactAO(c, P, R, { strength: 0.6 }); } });
  },
  onProduct: () => {},
  drawText(c, st, ctx) { drawTitleBlock(c, st, { ...ctx, sub: "" }, { fill: "#1d1a16", lh: 1.1 }); },
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "lines", { a: "29,26,22", text: "#f4efe6", glow: "29,26,22" }); },
  motion: [{ trans: ["cross", "push", "iris"], shots: [
    SH("open", camP.pullback(1.12, 1.0), { text: textIn(0.5, 0.95), reveal: true }),
    SH("hero", camP.drift(1.03, 0.025, 0), { text: () => 1 }),
    SH("detail", camP.focus("focusB", 1.12, 1.6, 0.9), { text: () => 0 }),
    SH("close", camP.rise(1.0, 1.05), { text: () => 1, cta: textIn(0, 0.3) })],
    extra: [SH("macro", camP.focus("focusA", 1.2, 1.7, 0.9), { text: () => 0 })] }],
});

/* ---------- 8) أجواء ليلية بوكيه (مشروبات/حلويات/مناسبات) ---------- */
const bokehnight = mkStyle({
  id: "bokehnight", label: "Bokeh Evening", textLum: 0.95,
  layouts(kind) {
    if (kind === "tall") return [lay("bk-a", { cx: 0.5, baseY: 0.76, maxH: 0.5, maxW: 0.8 }, T(0.5, 0.88, 0.84, 0.06, "center"), { x: 0.5, y: 0.945 }), lay("bk-b", { cx: 0.38, baseY: 0.8, maxH: 0.54, maxW: 0.66 }, T(0.94, 0.4, 0.4, 0.26, "right"), { x: 0.5, y: 0.935 })];
    if (kind === "land") return [lay("bk-l", { cx: 0.3, baseY: 0.84, maxH: 0.7, maxW: 0.4 }, T(0.52, 0.42, 0.42, 0.26, "left"), { x: 0.72, y: 0.8 })];
    return [lay("bk-a", { cx: 0.5, baseY: 0.74, maxH: 0.58, maxW: 0.74 }, T(0.5, 0.88, 0.84, 0.06, "center"), { x: 0.5, y: 0.95 }), lay("bk-c", { cx: 0.66, baseY: 0.78, maxH: 0.6, maxW: 0.52 }, T(0.07, 0.3, 0.38, 0.24, "left"), { x: 0.27, y: 0.9 })];
  },
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.foodAr}` : `600 ${s}px ${F.serifEnI}`),
  fitTitle(c, t, l, box, W) { return fitBox(c, this.titleText(t, l), this.titleFont(l), box, { max: W * 0.09, min: W * 0.04, maxLines: 1, lh: 1.05, spacing: 0 }); },
  titleText: (t) => t,
  layers(ctx) {
    const { mk, W, H, P, R } = ctx, k = kitOf(ctx), cx = R.x + R.w * 0.5, fy = R.baseY - H * 0.05, refl = buildReflection(mk, P, { depth: 0.45, strength: 0.45, blur: 1.6 });
    const bg = staticLayer(mk, W, H, (x) => {
      const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#0b0710"); g.addColorStop(0.6, "#221320"); g.addColorStop(1, "#0d0807"); x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.save(); x.globalCompositeOperation = "lighter"; softbox(x, cx, R.y + R.h * 0.4, W * 0.6, H * 0.4, k.key, 0.28); x.restore();
      const f = x.createLinearGradient(0, fy, 0, H); f.addColorStop(0, "#2a1a12"); f.addColorStop(1, "#0a0605"); x.fillStyle = f; x.fillRect(0, fy, W, H - fy); fillTex(x, W, H, texOf(ctx, "wood-floor-dark"), { scale: 1.1, alpha: 0.5, mode: "multiply", rect: [0, fy, W, H - fy] });
    });
    return stdLayers(ctx, { bg,
      back: (c, st) => { bokehFG(mk, c, st.t, W, H, { color: k.key, n: 11, seed: 14, alpha: 0.28 * st.light, zone: "top" }); bokehFG(mk, c, st.t, W, H, { color: k.accent, n: 6, seed: 5, alpha: 0.2 * st.light, zone: "top" }); kitFx2(ctx, c, st, "back", { noLeaves: true }); },
      front: (c, st) => { bokehFG(mk, c, st.t, W, H, { color: k.key, n: 5, seed: 22, alpha: 0.18 * st.light, zone: "bottom" }); kitFx2(ctx, c, st, "front"); },
      floor: (c, st) => { drawReflection(c, refl, P, R, 0.55 * clamp(st.reveal * st.light)); drawGroundShadow(mk, c, P, R, { lightDir: 1, k: 0.12, len: 0.4, strength: 0.9, softness: 1.2 }); contactAO(c, P, R, { strength: 0.9 }); } });
  },
  onProduct(c, st, ctx) { const k = kitOf(ctx); rimOn(() => k.key, 0.5, 1)(c, st, ctx); },
  drawText(c, st, ctx) { const k = kitOf(ctx); drawTitleBlock(c, st, { ...ctx, sub: "" }, { fill: titleFill(k), glow: `rgba(${k.accent},0.35)`, glowBlur: 0.25, lh: 1.05 }); },
  drawCta(c, st, ctx) { const k = kitOf(ctx); ctaDraw(c, st, ctx, "ribbon", { a: k.accent, text: "#241006", glow: k.accent }); },
  motion: [{ trans: ["iris", "dip", "slideup"], shots: [
    SH("open", camP.rise(1.0, 1.1), { reveal: true, text: textIn(0.6, 1) }),
    SH("hero", camP.drift(1.07, -0.03, -0.01), { text: () => 1 }),
    SH("detail", camP.focusPan("focusB", "focusC", 1.4), { text: () => 0 }),
    SH("close", camP.pullback(1.12, 1.0), { text: () => 1, cta: textIn(0, 0.3) })],
    extra: [SH("macro", camP.focus("focusA", 1.2, 1.75, 0.95), { text: () => 0 })] }],
});

export const DIRECTIONS2 = { sunlit, billboard, neontech, luxespot, splitcolor, dynamic, minimal, bokehnight };

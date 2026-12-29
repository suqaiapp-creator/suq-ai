/*
 * اتجاهات إخراج عامة (studio / editorial / architect). كل اتجاه يقرأ «عدّة المشهد» (ctx.kit من intel.js):
 * الخامات والإضاءة والمؤثرات تتغيّر حسب فئة المنتج، والتكوين يبقى قابلاً لإعادة الاستخدام. تتطلب مكتبة الخامات (ctx.lib).
 */
import { texturedFloor, texturedPlinth } from "./library-core.js";
import { KITS, paperFor, popColor } from "./intel.js";
import { clamp, TAU, blurred, softFill, buildReflection, drawReflection, drawGroundShadow as dgs0, contactAO as cao0, bokehFG, buildRim, drawRim, glint, smokeLayers, hazeBand, particles, palmShadow, speedLines, lightTrails, ringsOptical, fitBox, rr, vgrad } from "./fx.js";
import { F, staticLayer, textRect, LAY, T, ctaDraw, drawTitleBlock, macroPanel, camP, SH, textIn } from "./recipes.js";

/* ظل ذكي: منتج بقاعدة مسطحة = ظل ملاصق؛ منتج يلامس بنقطة (حذاء/كاميرا) = ظل طافٍ ناعم تحت الجسم (لا «تعليق» مفاجئ) */
function drawGroundShadow(mk, c, P, R, o = {}) {
  if (R.rest !== "point") return dgs0(mk, c, P, R, o);
  const cx = R.x + R.w * 0.5, y = R.baseY + R.h * 0.006, rx = R.w * 0.46, ry = R.h * 0.04, st = o.strength ?? 0.8;
  c.save(); c.translate(cx, y); c.scale(1, ry / rx); let g = c.createRadialGradient(0, 0, 0, 0, 0, rx); g.addColorStop(0, `rgba(0,0,0,${0.62 * st})`); g.addColorStop(0.55, `rgba(0,0,0,${0.3 * st})`); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx, 0, TAU); c.fill(); c.restore();
  c.save(); c.translate(cx - R.w * 0.06, y); c.scale(1, ry / rx * 0.5); g = c.createRadialGradient(0, 0, 0, 0, 0, rx * 0.6); g.addColorStop(0, `rgba(0,0,0,${0.55 * st})`); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx * 0.6, 0, TAU); c.fill(); c.restore();
}
const contactAO = (c, P, R, o = {}) => cao0(c, P, R, { ...o, strength: (o.strength ?? 0.8) * (R.rest === "point" ? 0.5 : 1) });
const need = (ctx) => { if (!ctx.lib) throw new Error("direction recipes need the asset library (ZAHLA_LIB=1)"); return ctx.lib; };
const kitOf = (ctx) => ctx.kit || KITS.perfume;
const texOf = (ctx, id) => { const t = need(ctx).tex; return t[id] || t["marble-white"]; };
function softbox(x, cx, cy, rx, ry, color, a, rot = 0) { x.save(); x.translate(cx, cy); x.rotate(rot); x.scale(1, ry / rx); const g = x.createRadialGradient(0, 0, 0, 0, 0, rx); g.addColorStop(0, `rgba(${color},${a})`); g.addColorStop(0.45, `rgba(${color},${a * 0.45})`); g.addColorStop(1, `rgba(${color},0)`); x.fillStyle = g; x.beginPath(); x.arc(0, 0, rx, 0, TAU); x.fill(); x.restore(); }
function fillTex(x, W, H, t, { scale = 1, alpha = 1, mode = "source-over", rect = [0, 0, W, H] } = {}) { const pat = x.createPattern(t.img, "repeat"); x.save(); x.globalAlpha = alpha; x.globalCompositeOperation = mode; x.beginPath(); x.rect(...rect); x.clip(); x.scale(scale, scale); x.fillStyle = pat; x.fillRect(rect[0] / scale, rect[1] / scale, rect[2] / scale, rect[3] / scale); x.restore(); }
function block(mk, W, H, cx, topY, w, depth, h, t, o = {}) {
  const c = mk(W, H), x = c.getContext("2d"), x0 = cx - w / 2, img = t.img, sc = o.scale ?? 0.5;
  x.save(); x.beginPath(); x.rect(x0, topY - depth / 2, w, depth); x.clip(); x.drawImage(img, img.width * 0.1, img.height * 0.15, img.width * sc, img.width * sc * (depth / w), x0, topY - depth / 2, w, depth);
  const tg = x.createLinearGradient(0, topY - depth / 2, 0, topY + depth / 2); tg.addColorStop(0, `rgba(255,248,230,${o.topLift ?? 0.18})`); tg.addColorStop(1, "rgba(0,0,0,0.12)"); x.fillStyle = tg; x.fillRect(x0, topY - depth / 2, w, depth); x.restore();
  x.save(); x.beginPath(); x.rect(x0, topY + depth / 2, w, h); x.clip(); x.drawImage(img, img.width * 0.4, img.height * 0.5, img.width * sc, img.width * sc * (h / w), x0, topY + depth / 2, w, h);
  const fg = x.createLinearGradient(0, topY + depth / 2, 0, topY + depth / 2 + h); fg.addColorStop(0, "rgba(0,0,0,0.38)"); fg.addColorStop(1, "rgba(0,0,0,0.62)"); x.fillStyle = fg; x.fillRect(x0, topY + depth / 2, w, h);
  const sg = x.createLinearGradient(x0, 0, x0 + w, 0); sg.addColorStop(0, "rgba(0,0,0,0)"); sg.addColorStop(1, "rgba(0,0,0,0.35)"); x.fillStyle = sg; x.fillRect(x0, topY + depth / 2, w, h); x.restore();
  x.fillStyle = `rgba(${o.edge || "255,240,210"},0.55)`; x.fillRect(x0, topY + depth / 2 - 1, w, Math.max(1.5, W * 0.0016));
  return c;
}
const silhouetteLayer = (mk, P, R, rgb) => { const c = mk(Math.round(R.w), Math.round(R.h)), x = c.getContext("2d"); x.drawImage(P.sil, 0, 0, c.width, c.height); x.globalCompositeOperation = "source-in"; x.fillStyle = `rgb(${rgb})`; x.fillRect(0, 0, c.width, c.height); return c; };
/* مؤثرات حسب الفئة (kit.fx): zone = back | front */
function kitFx(ctx, c, st, zone, o = {}) {
  const { mk, W, H, R } = ctx, kit = kitOf(ctx), a = st.light, cx = R.x + R.w * 0.5, fx = kit.fx || [];
  for (const f of fx) {
    if (zone === "back") {
      if (f === "smoke") smokeLayers(mk, c, st.t, W, H, { x0: cx + R.w * 0.45, y0: R.baseY, height: R.h * 1.1, color: "255,236,210", alpha: (o.smoke ?? 0.2) * a, seed: 4, filaments: 6, drift: 0.07 });
      if (f === "steam") smokeLayers(mk, c, st.t, W, H, { x0: cx, y0: R.y + R.h * 0.3, height: H * 0.28, color: "255,244,222", alpha: 0.12 * a, seed: 12, filaments: 4, plume: false, drift: 0.05, width: 0.9 });
      if (f === "speed") speedLines(c, W, H, st.t, { y0: 0.2, y1: 0.78, n: 18, color: kit.key, alpha: 0.32 * a, seed: 3, dir: 1 });
      if (f === "trails") lightTrails(c, st.t, W, H, { cy: (R.y + R.h * 0.55) / H, colors: [`rgb(${kit.key})`, `rgb(${kit.fill})`, `rgb(${kit.key})`], count: 5, amp: 0.05, speed: 0.4, glow: a, alpha: 0.7 * a, seed: 5, tilt: 0.1 });
      if (f === "rings") ringsOptical(c, W, H, cx, R.y + R.h * 0.5, st.t, { color: kit.key, n: 5, alpha: 0.28 * a });
      if (f === "leaves" && !o.noLeaves) palmShadow(c, W, H, st.t, { x: o.leafX ?? 0.08, y: -0.04, alpha: 0.32, size: 0.55, seed: 12 });
    } else {
      if (f === "dust" || f === "chalk") particles(mk, c, st.t, W, H, { n: f === "chalk" ? 46 : 30, seed: 6, color: f === "chalk" ? "235,240,255" : "255,225,180", rise: f === "chalk" ? 0.02 : 0.012, size: f === "chalk" ? [0.8, 3.2] : [0.7, 2.2], alpha: [0.08, 0.5], bokeh: 0.1 });
      if (f === "embers") particles(mk, c, st.t, W, H, { n: 20, seed: 11, color: kit.key, rise: 0.06, sway: 0.04, size: [2, 4.5], alpha: [0.3, 0.95], bokeh: 0.3, twinkle: 3 });
      if (f === "mist") { hazeBand(mk, c, st.t, W, H, R.baseY, { color: "235,250,235", alpha: 0.07 * a, n: 4, seed: 7 }); particles(mk, c, st.t, W, H, { n: 26, seed: 9, color: "255,255,240", rise: 0.008, size: [1, 3.5], alpha: [0.12, 0.5], bokeh: 0.5 }); }
    }
  }
}
const lay = (id, prod, text, cta, side = 0) => LAY(id, side, 1, prod, text, cta);
const commonDetail = (c, st, ctx, D) => { const W = ctx.W, k = kitOf(ctx); macroPanel(c, st, ctx, D, { wFrac: 0.8, sweep: k.accent, label: `rgb(${k.accent})`, labelGlow: `rgba(${k.accent},0.4)`, panelBg: "#0a0a0a", clip: (cc, x0, y0, s) => { rr(cc, x0, y0, s, s, s * 0.03); cc.clip(); }, frame: (cc, x0, y0, s) => { cc.strokeStyle = `rgba(${k.accent},0.85)`; cc.lineWidth = Math.max(2, W * 0.0025); rr(cc, x0, y0, s, s, s * 0.03); cc.stroke(); } }); };
const keyAnim = (ctx, c, st, cx, cy, rx, ry, a) => { const k = kitOf(ctx); c.save(); c.globalCompositeOperation = "lighter"; softbox(c, cx + Math.sin(st.t * 0.5) * ctx.W * 0.16, cy, rx, ry, k.key, a * st.light); c.restore(); };
const base = { groups: [], textBox: textRect, transition: (c, k, ctx) => { const a = Math.sin(clamp(k) * Math.PI); c.fillStyle = `rgba(0,0,0,${0.7 * a})`; c.fillRect(0, 0, ctx.W, ctx.H); }, drawDetail: commonDetail };
const palette = (kit) => ({ accent: kit.accent, c1: kit.accent, cream: "255,238,214", vignette: 0.55 });
const scrim = (c, W, H, y0, a = 0.55) => { const g = c.createLinearGradient(0, y0, 0, H); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.5, `rgba(0,0,0,${a * 0.7})`); g.addColorStop(1, `rgba(0,0,0,${a})`); c.fillStyle = g; c.fillRect(0, y0, W, H - y0); };
const titleFill = (k) => (cc, y0, h) => vgrad(cc, y0, y0 + h * 1.2, [[0, k.title[0]], [0.5, k.title[1]], [1, k.title[2]]]);

/* ================= 1) استوديو سينمائي ================= */
const studio = {
  ...base, id: "studio", label: "Cinematic Studio", textLum: 0.9,
  palette: (t, v, n, o) => ({ ...palette(o.kit || KITS.perfume), vignette: 0.6 }),
  layouts(kind) {
    if (kind === "tall") return [lay("studio", { cx: 0.5, baseY: 0.68, maxH: 0.5, maxW: 0.88 }, T(0.5, 0.855, 0.84, 0.055, "center"), { x: 0.5, y: 0.94 })];
    if (kind === "land") return [lay("studio", { cx: 0.68, baseY: 0.84, maxH: 0.74, maxW: 0.42 }, T(0.07, 0.42, 0.42, 0.2, "left"), { x: 0.27, y: 0.8 }, 1)];
    return [lay("studio", { cx: 0.5, baseY: 0.75, maxH: 0.64, maxW: 0.7 }, T(0.5, 0.87, 0.8, 0.07, "center"), { x: 0.5, y: 0.95 })];
  },
  titleText: (t, l) => (l === "ar" ? t : t.toUpperCase()),
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.serifAr}` : `700 ${s}px ${F.cinzel}`),
  fitTitle(c, title, lang, box, W) { return fitBox(c, this.titleText(title, lang), this.titleFont(lang), box, { max: W * (lang === "ar" ? 0.096 : 0.062), min: W * (lang === "ar" ? 0.053 : 0.035), maxLines: 1, lh: 1.1, spacing: lang === "ar" ? 0 : 0.14 }); },
  layers(ctx) {
    const { mk, W, H, P, R } = ctx, k = kitOf(ctx), fy = R.baseY - H * 0.075, cx = R.x + R.w * 0.5, midY = R.y + R.h * 0.5, refl = buildReflection(mk, P, { depth: 0.55, strength: 0.6, blur: 1.3 });
    const bg = staticLayer(mk, W, H, (x) => {
      const g = x.createLinearGradient(0, 0, 0, fy); g.addColorStop(0, "#050506"); g.addColorStop(1, "#171210"); x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.save(); x.globalCompositeOperation = "lighter"; softbox(x, cx - W * 0.1, midY - H * 0.05, W * 0.55, H * 0.46, k.key, 0.5); softbox(x, cx + W * 0.42, midY + H * 0.05, W * 0.3, H * 0.4, k.fill, 0.22); softbox(x, cx, fy - H * 0.02, W * 0.7, H * 0.07, k.key, 0.26); x.restore();
      x.drawImage(texturedFloor(mk, W, H, fy, texOf(ctx, k.floor), { tint: k.floorTint, lightX: cx, light: k.key, lightA: 0.5, fogTop: 0.5, fogMid: 0.38, fogBot: 0.58, scale: 1.25, horizon: 0.22 }), 0, 0);
      const hz = x.createLinearGradient(0, fy - H * 0.05, 0, fy + H * 0.05); hz.addColorStop(0, "rgba(0,0,0,0)"); hz.addColorStop(0.5, `rgba(${k.key},0.1)`); hz.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = hz; x.fillRect(0, fy - H * 0.05, W, H * 0.1);
      scrim(x, W, H, H * 0.78, 0.5);
    });
    return [
      { id: "bg", depth: 0.4, tags: ["bg"], draw: (c, st) => { c.globalAlpha = 0.25 + 0.75 * st.light; bg.draw(c); c.globalAlpha = 1; } },
      { id: "key", depth: 0.5, tags: ["bg"], draw: (c, st) => keyAnim(ctx, c, st, cx, midY, W * 0.3, H * 0.32, 0.1) },
      { id: "fx-back", depth: 0.7, tags: ["bg"], draw: (c, st) => kitFx2(ctx, c, st, "back") },
      { id: "floor", depth: 1, draw: (c, st) => { drawReflection(c, refl, P, R, 0.95 * clamp(st.reveal * st.light)); drawGroundShadow(mk, c, P, R, { lightDir: 1, k: 0.12, len: 0.4, strength: 0.95, softness: 1.2 }); contactAO(c, P, R, { strength: 0.9 }); } },
      { id: "product", depth: 1 },
      { id: "fx-front", depth: 1.2, draw: (c, st) => { hazeBand(mk, c, st.t, W, H, R.baseY + H * 0.01, { color: k.key, alpha: 0.04 * st.light, n: 4, seed: 3 }); kitFx2(ctx, c, st, "front"); } },
    ];
  },
  onProduct(c, st, ctx) { const { mk, P, R } = ctx, k = kitOf(ctx), K = (ctx.cache ||= {}); if (!K.a) { K.a = buildRim(mk, P, R, { color: k.key, side: -1, width: 0.012 }); K.b = buildRim(mk, P, R, { color: k.fill, side: 1, width: 0.01 }); } drawRim(c, K.a, R, 0.5 * st.light); drawRim(c, K.b, R, 0.3 * st.light); glint(mk, c, P, R, st.sweep, { color: k.key, width: 0.05, strength: 0.25, lum: ctx.traits.lum, cap: 0.26 }); },
  drawText(c, st, ctx) { const k = kitOf(ctx); drawTitleBlock(c, st, { ...ctx, sub: "" }, { fill: titleFill(k), glow: `rgba(${k.accent},0.3)`, glowBlur: 0.2, lh: 1.1, subFont: (l) => (s) => `600 ${s}px ${F.cinzel}`, subFill: "#fff", subScale: 0.4, subDy: 1.3 }); },
  drawCta(c, st, ctx) { const k = kitOf(ctx); ctaDraw(c, st, ctx, "lines", { a: k.accent, text: "#201409", glow: k.accent }); },
  motion: [{ trans: ["zoom", "dip", "wipe"], shots: [
    SH("open", camP.focus("focusA", 1.9, 1.0, 0.95), { reveal: true, text: textIn(0.7, 1) }),
    SH("hero", camP.focusPan("focusA", "focusC", 1.38), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.7) }),
    SH("detail", camP.focus("focusB", 1.2, 1.9, 0.95), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) }),
    SH("close", camP.pushDy(1.12, 1.0, -0.015), { text: () => 1, cta: textIn(0, 0.3), sweep: (u) => (u > 0.2 && u < 0.7 ? (u - 0.2) / 0.5 : -1) })],
    extra: [SH("macro", camP.focus("focusC", 1.2, 1.75, 0.95), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) })] }],
};

/* ================= 2) تحريري عصري ================= */
const editorial = {
  ...base, id: "editorial", label: "Modern Editorial", textLum: 0.1,
  palette: (t, v, n, o) => ({ ...palette(o.kit || KITS.perfume), accent: "28,22,18", c1: o.kit?.accent || "28,22,18", vignette: 0.1 }),
  layouts(kind) {
    if (kind === "tall") return [lay("editorial", { cx: 0.5, baseY: 0.78, maxH: 0.5, maxW: 0.84 }, T(0.08, 0.13, 0.84, 0.1, "left"), { x: 0.5, y: 0.935 })];
    if (kind === "land") return [lay("editorial", { cx: 0.7, baseY: 0.84, maxH: 0.7, maxW: 0.34 }, T(0.07, 0.36, 0.4, 0.3, "left"), { x: 0.26, y: 0.84 }, 1)];
    return [lay("editorial", { cx: 0.66, baseY: 0.79, maxH: 0.66, maxW: 0.46 }, T(0.07, 0.25, 0.4, 0.32, "left"), { x: 0.25, y: 0.9 }, 1)];
  },
  titleText: (t) => t,
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.arBold}` : `600 ${s}px ${F.serifEn}`),
  fitTitle(c, title, lang, box, W) { return fitBox(c, title, this.titleFont(lang), box, { max: W * 0.12, min: W * 0.045, maxLines: 3, lh: 1.02, spacing: 0 }); },
  layers(ctx) {
    const { mk, W, H, P, R } = ctx, k = kitOf(ctx), fy = R.baseY - H * 0.05, cx = R.x + R.w * 0.5, side = ctx.L.side >= 0 ? 1 : -1, refl = buildReflection(mk, P, { depth: 0.22, strength: 0.16, blur: 3 }), paper = paperFor(k, ctx.traits);
    const bg = staticLayer(mk, W, H, (x) => {
      x.fillStyle = paper; x.fillRect(0, 0, W, H); fillTex(x, W, H, texOf(ctx, "concrete-fine"), { scale: 1.6, alpha: 0.4, mode: "multiply" });
      const wl = x.createLinearGradient(0, 0, W, 0); wl.addColorStop(side > 0 ? 0 : 1, "rgba(255,246,228,0.5)"); wl.addColorStop(side > 0 ? 1 : 0, "rgba(90,70,50,0.28)"); x.fillStyle = wl; x.fillRect(0, 0, W, fy);
      x.drawImage(texturedFloor(mk, W, H, fy, texOf(ctx, k.floorL || k.floor), { tint: k.floorLight, fogTop: 0.2, fogMid: 0.1, fogBot: 0.18, scale: 1.0, horizon: 0.18, lightX: cx, light: "255,244,225", lightA: 0.25 }), 0, 0);
      const sh = x.createLinearGradient(0, fy - 4, 0, fy + 6); sh.addColorStop(0, "rgba(60,44,30,0)"); sh.addColorStop(0.5, "rgba(60,44,30,0.28)"); sh.addColorStop(1, "rgba(60,44,30,0)"); x.fillStyle = sh; x.fillRect(0, fy - 4, W, 10);
    });
    const silW = silhouetteLayer(mk, P, R, "70,52,36");
    return [
      { id: "bg", depth: 0.4, tags: ["bg"], draw: (c, st) => { c.globalAlpha = 0.3 + 0.7 * st.light; bg.draw(c); c.globalAlpha = 1; } },
      { id: "window", depth: 0.5, tags: ["bg"], draw: (c, st) => { softFill(c, W, H, W * 0.03, (x) => { x.fillStyle = "rgb(255,250,236)"; x.translate(W * (side > 0 ? 0.78 : 0.22) + Math.sin(st.t * 0.3) * W * 0.05, 0); x.rotate(side * 0.38); x.fillRect(-W * 0.12, -H * 0.2, W * 0.24, H * 1.4); }, { alpha: 0.5 * st.light }); } },
      { id: "leaves", depth: 0.55, tags: ["bg"], when: () => (k.fx || []).includes("leaves"), draw: (c, st) => palmShadow(c, W, H, st.t, { x: side > 0 ? 0.0 : 0.6, y: -0.05, alpha: 0.2, size: 0.55, seed: 21 }) },
      { id: "wallshadow", depth: 0.6, tags: ["bg"], draw: (c, st) => { const b = blurred(mk, silW, R.w * 0.035); c.save(); c.globalAlpha = 0.3 * st.light; c.drawImage(b, R.x - side * R.w * 0.38 - b.pad, R.y - R.h * 0.01 - b.pad); c.restore(); } },
      { id: "floor", depth: 1, draw: (c, st) => { drawReflection(c, refl, P, R, 0.6 * clamp(st.reveal * st.light)); drawGroundShadow(mk, c, P, R, { lightDir: side, k: 0.2, len: 0.75, strength: 0.6, softness: 2.2 }); contactAO(c, P, R, { strength: 0.65 }); } },
      { id: "product", depth: 1 },
      { id: "front", depth: 1.1, draw: (c, st) => { if ((k.fx || []).includes("mist")) kitFx({ ...ctx, kit: { ...k, fx: ["mist"] } }, c, st, "front"); } },
    ];
  },
  onProduct(c, st, ctx) { const { mk, P, R } = ctx, K = (ctx.cache ||= {}); K.a ||= buildRim(mk, P, R, { color: "255,248,232", side: ctx.L.side >= 0 ? 1 : -1, width: 0.008 }); drawRim(c, K.a, R, 0.3 * st.light); },
  drawText(c, st, ctx) { drawTitleBlock(c, st, ctx, { fill: () => "#1d1712", lh: 1.02, ornDy: 0.4, ornament: (cc, o) => { const w = Math.min(o.W * 0.1, o.fit.w * 0.5), x0 = o.L.text.align === "right" ? o.x - w : o.x; cc.save(); cc.globalAlpha = o.a; cc.fillStyle = "#1d1712"; cc.fillRect(x0, o.y, w, Math.max(2, o.W * 0.0025)); cc.restore(); }, subFont: (l) => (s) => `600 ${s}px ${l === "ar" ? F.uiAr : F.ui}`, subFill: "rgba(29,23,18,0.8)", subScale: 0.24, subDy: 1.25, subSpacing: 0.22 }); },
  drawCta(c, st, ctx) { ctaDraw(c, st, ctx, "lines", { a: "29,23,18", text: "#fff", glow: "0,0,0" }); },
  motion: [{ trans: ["slide", "cross", "slide"], shots: [
    SH("open", camP.truck(1.1, 0.05, -0.02), { reveal: true, text: textIn(0.7, 1) }),
    SH("hero", camP.focusPan("focusA", "focusC", 1.22), { text: () => 1, sweep: (u) => clamp((u - 0.1) / 0.65) }),
    SH("detail", () => ({}), { type: "panel" }),
    SH("close", camP.push(1.0, 1.07), { text: () => 1, cta: textIn(0, 0.3), sweep: () => -1 })],
    extra: [SH("macro", camP.focus("focusA", 1.1, 1.65, 0.9), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) })] }],
};

/* ================= 3) معماري فاخر ================= */
const architect = {
  ...base, id: "architect", label: "Architectural Luxury", textLum: 0.92,
  palette: (t, v, n, o) => ({ ...palette(o.kit || KITS.perfume), vignette: 0.5 }),
  layouts(kind) {
    if (kind === "tall") return [lay("arch", { cx: 0.5, baseY: 0.66, maxH: 0.46, maxW: 0.7 }, T(0.5, 0.855, 0.84, 0.05, "center"), { x: 0.5, y: 0.94 })];
    if (kind === "land") return [lay("arch", { cx: 0.68, baseY: 0.82, maxH: 0.66, maxW: 0.36 }, T(0.07, 0.42, 0.42, 0.2, "left"), { x: 0.27, y: 0.8 }, 1)];
    return [lay("arch", { cx: 0.5, baseY: 0.69, maxH: 0.55, maxW: 0.5 }, T(0.5, 0.875, 0.8, 0.06, "center"), { x: 0.5, y: 0.95 })];
  },
  titleText: (t, l) => (l === "ar" ? t : t.toUpperCase()),
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.techAr}` : `600 ${s}px ${F.techEn}`),
  fitTitle(c, title, lang, box, W) { return fitBox(c, this.titleText(title, lang), this.titleFont(lang), box, { max: W * (lang === "ar" ? 0.078 : 0.05), min: W * (lang === "ar" ? 0.045 : 0.03), maxLines: 1, lh: 1.1, spacing: lang === "ar" ? 0 : 0.28 }); },
  layers(ctx) {
    const { mk, W, H, P, R } = ctx, k = kitOf(ctx), cx = R.x + R.w * 0.5, topY = R.baseY, d2 = H * 0.035, h2 = H * 0.03, w2 = Math.max(R.w * 1.5, W * 0.34), w1 = w2 * 1.45, fy = topY + h2 + d2 / 2 + H * 0.035;
    const refl = buildReflection(mk, P, { depth: 0.16, strength: 0.28, blur: 2 }), nw = Math.max(W * 0.62, R.w * 1.5), nTop = Math.max(H * 0.05, R.y - H * 0.08), nx0 = cx - nw / 2, nx1 = cx + nw / 2, nr = nw / 2, isArch = k.niche === "arch";
    const path = (x, inset = 0) => { x.beginPath(); if (isArch) { x.moveTo(nx0 + inset, fy); x.lineTo(nx0 + inset, nTop + nr); x.arc(cx, nTop + nr, nr - inset, Math.PI, 0); x.lineTo(nx1 - inset, fy); } else { x.rect(nx0 + inset, nTop - inset, nw - inset * 2, fy - nTop + inset); } x.closePath(); };
    const bg = staticLayer(mk, W, H, (x) => {
      x.fillStyle = k.wallBase; x.fillRect(0, 0, W, H); fillTex(x, W, H, texOf(ctx, k.wallTex), { scale: 1.3, alpha: 0.9, mode: "multiply" });
      const wl = x.createLinearGradient(0, 0, W, 0); wl.addColorStop(0, `rgba(${k.key},0.3)`); wl.addColorStop(0.5, "rgba(0,0,0,0)"); wl.addColorStop(1, "rgba(0,0,0,0.5)"); x.fillStyle = wl; x.fillRect(0, 0, W, H);
      const vg = x.createLinearGradient(0, 0, 0, fy); vg.addColorStop(0, "rgba(0,0,0,0.45)"); vg.addColorStop(0.5, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.3)"); x.fillStyle = vg; x.fillRect(0, 0, W, fy);
      x.save(); path(x, -W * 0.004); x.clip(); x.fillStyle = "#14100c"; x.fillRect(0, 0, W, H);
      fillTex(x, W, H, texOf(ctx, k.plat), { scale: 0.8, alpha: 0.5, mode: "screen", rect: [nx0, nTop, nw, fy - nTop] }); x.fillStyle = "rgba(40,30,22,0.55)"; x.fillRect(nx0, nTop, nw, fy - nTop);
      x.globalCompositeOperation = "lighter"; softbox(x, cx, nTop + nr * 0.9, nr * 1.1, nr * 1.3, k.key, 0.55); softbox(x, cx, topY - R.h * 0.35, nw * 0.7, R.h * 0.8, k.key, 0.32); x.globalCompositeOperation = "source-over";
      const ed = x.createLinearGradient(nx0, 0, nx1, 0); ed.addColorStop(0, "rgba(0,0,0,0.6)"); ed.addColorStop(0.18, "rgba(0,0,0,0)"); ed.addColorStop(0.82, "rgba(0,0,0,0)"); ed.addColorStop(1, "rgba(0,0,0,0.7)"); x.fillStyle = ed; x.fillRect(nx0, nTop, nw, fy - nTop); x.restore();
      x.save(); x.strokeStyle = `rgba(${k.accent},0.55)`; x.lineWidth = Math.max(2, W * 0.003); if (k.id === "tech") { x.shadowColor = `rgba(${k.accent},0.9)`; x.shadowBlur = W * 0.012; } path(x, 0); x.stroke(); x.restore();
      x.save(); x.strokeStyle = "rgba(0,0,0,0.5)"; x.lineWidth = Math.max(3, W * 0.006); path(x, -W * 0.007); x.stroke(); x.restore();
      x.drawImage(texturedFloor(mk, W, H, fy, texOf(ctx, k.floor), { tint: k.floorTint, fogTop: 0.5, fogMid: 0.5, fogBot: 0.62, scale: 1.2, horizon: 0.2, lightX: cx, light: k.key, lightA: 0.5 }), 0, 0);
      scrim(x, W, H, H * 0.8, 0.5);
    });
    const b1 = block(mk, W, H, cx, topY + h2 + d2 * 0.9, w1, d2 * 1.2, H * 0.03, texOf(ctx, k.plat), { scale: 0.6, edge: k.accent }), b2 = block(mk, W, H, cx, topY, w2, d2, h2, texOf(ctx, k.plat), { scale: 0.5, topLift: 0.28, edge: k.accent });
    return [
      { id: "bg", depth: 0.4, tags: ["bg"], draw: (c, st) => { c.globalAlpha = 0.25 + 0.75 * st.light; bg.draw(c); c.globalAlpha = 1; } },
      { id: "key", depth: 0.5, tags: ["bg"], draw: (c, st) => keyAnim(ctx, c, st, cx, R.y + R.h * 0.3, W * 0.25, H * 0.28, 0.1) },
      { id: "fx-back", depth: 0.7, tags: ["bg"], draw: (c, st) => kitFx2(ctx, c, st, "back", { smoke: 0.14, leafX: 0.0 }) },
      { id: "blocks", depth: 1, draw: (c) => { c.drawImage(b1, 0, 0); c.drawImage(b2, 0, 0); } },
      { id: "floor", depth: 1, draw: (c, st) => { c.save(); c.beginPath(); c.rect(cx - w2 / 2, topY - R.h * 0.2, w2, R.h * 0.25); c.clip(); drawReflection(c, refl, P, R, 0.45 * clamp(st.reveal * st.light)); c.restore(); drawGroundShadow(mk, c, P, R, { lightDir: -1, k: 0.12, len: 0.35, strength: 0.85, softness: 1.2 }); contactAO(c, P, R, { strength: 0.9 }); } },
      { id: "product", depth: 1 },
      { id: "fx-front", depth: 1.2, draw: (c, st) => { hazeBand(mk, c, st.t, W, H, fy, { color: k.key, alpha: 0.04 * st.light, n: 4, seed: 5 }); kitFx2(ctx, c, st, "front"); } },
    ];
  },
  onProduct(c, st, ctx) { const { mk, P, R } = ctx, k = kitOf(ctx), K = (ctx.cache ||= {}); K.a ||= buildRim(mk, P, R, { color: k.key, side: -1, width: 0.011 }); drawRim(c, K.a, R, 0.45 * st.light); glint(mk, c, P, R, st.sweep, { color: k.key, width: 0.05, strength: 0.25, lum: ctx.traits.lum, cap: 0.26 }); },
  drawText(c, st, ctx) { const k = kitOf(ctx); drawTitleBlock(c, st, { ...ctx, sub: "" }, { fill: titleFill(k), glow: "rgba(0,0,0,0.5)", glowBlur: 0.1, shadow: { color: "rgba(0,0,0,0.6)", dx: 0.03, dy: 0.05 }, lh: 1.1, subFont: (l) => (s) => `500 ${s}px ${F.ui}`, subFill: "#fff", subScale: 0.4, subDy: 1.4 }); },
  drawCta(c, st, ctx) { const k = kitOf(ctx); ctaDraw(c, st, ctx, "outline", { a: k.accent, text: "#201409", glow: k.accent }); },
  motion: [{ trans: ["dip", "zoom", "dip"], shots: [
    SH("open", camP.pushDy(1.18, 1.0, -0.05), { reveal: true, text: textIn(0.7, 1) }),
    SH("hero", camP.push(1.0, 1.13), { text: () => 1, sweep: (u) => clamp((u - 0.15) / 0.6) }),
    SH("detail", camP.focus("focusA", 1.15, 1.8, 0.95), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) }),
    SH("close", camP.orbit(1.06, 1.0, 0.02), { text: () => 1, cta: textIn(0, 0.3), sweep: () => -1 })],
    extra: [SH("macro", camP.focus("focusB", 1.2, 1.7, 0.9), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) })] }],
};

/* مؤثرات إضافية للعدّات الجديدة */
const _kitFx = kitFx;
function kitFx2(ctx, c, st, zone, o) {
  _kitFx(ctx, c, st, zone, o);
  const { mk, W, H, R } = ctx, k = kitOf(ctx);
  if (zone === "front" && (k.fx || []).includes("sparkle")) particles(mk, c, st.t, W, H, { n: 44, seed: 13, color: k.accent, rise: 0.004, sway: 0.01, size: [1.2, 3.6], alpha: [0.2, 0.95], twinkle: 3.2, area: [0.1, 0.12, 0.8, 0.75] });
  if (zone === "front" && (k.fx || []).includes("droplets")) particles(mk, c, st.t, W, H, { n: 36, seed: 17, color: "235,248,255", rise: -0.03, size: [1.5, 4], alpha: [0.2, 0.7], bokeh: 0.4, area: [0.05, 0.05, 0.9, 0.7] });
}
const popLum = (pc) => pc.l;

/* ================= 4) ألوان جريئة (pop): بيع مباشر بلون من المنتج/الفئة ================= */
const pop = {
  ...base, id: "pop", label: "Bold Colour Pop", textLum: 0.12,
  palette: (t, v, n, o) => ({ ...palette(o.kit || KITS.perfume_incense), vignette: 0.25 }),
  layouts(kind) {
    if (kind === "tall") return [lay("pop", { cx: 0.5, baseY: 0.8, maxH: 0.5, maxW: 0.82 }, T(0.07, 0.12, 0.86, 0.12, "left"), { x: 0.5, y: 0.935 })];
    if (kind === "land") return [lay("pop", { cx: 0.7, baseY: 0.86, maxH: 0.74, maxW: 0.4 }, T(0.07, 0.3, 0.44, 0.3, "left"), { x: 0.27, y: 0.82 }, 1)];
    return [lay("pop", { cx: 0.5, baseY: 0.8, maxH: 0.62, maxW: 0.8 }, T(0.07, 0.14, 0.86, 0.13, "left"), { x: 0.5, y: 0.935 })];
  },
  titleText: (t, l) => (l === "ar" ? t : t.toUpperCase()),
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.techAr}` : `700 ${s}px ${F.techEn}`),
  fitTitle(c, title, lang, box, W) { return fitBox(c, this.titleText(title, lang), this.titleFont(lang), box, { max: W * 0.1, min: W * 0.045, maxLines: 2, lh: 1.0, spacing: 0 }); },
  layers(ctx) {
    const { mk, W, H, P, R } = ctx, k = kitOf(ctx), pc = popColor(k, ctx.traits), fy = R.baseY - H * 0.06, cx = R.x + R.w * 0.5, hs = (l, s = pc.s) => `hsl(${pc.h},${s}%,${Math.max(4, Math.min(96, l))}%)`;
    const bg = staticLayer(mk, W, H, (x) => {
      const g = x.createLinearGradient(0, 0, 0, fy); g.addColorStop(0, hs(pc.l + 8)); g.addColorStop(1, hs(pc.l - 6)); x.fillStyle = g; x.fillRect(0, 0, W, H);
      const rr0 = Math.max(R.w, R.h) * 0.72; let dg = x.createRadialGradient(cx, R.y + R.h * 0.5, rr0 * 0.1, cx, R.y + R.h * 0.5, rr0); dg.addColorStop(0, hs(pc.l + 20, pc.s - 10)); dg.addColorStop(0.97, hs(pc.l + 12, pc.s - 5)); dg.addColorStop(1, hs(pc.l + 12, pc.s - 5)); x.fillStyle = dg; x.beginPath(); x.arc(cx, R.y + R.h * 0.5, rr0, 0, TAU); x.fill();
      x.strokeStyle = `hsla(${pc.h},${pc.s}%,${pc.l + 28}%,0.5)`; x.lineWidth = Math.max(2, W * 0.003); x.beginPath(); x.arc(cx, R.y + R.h * 0.5, rr0 * 1.16, 0, TAU); x.stroke();
      const fl = x.createLinearGradient(0, fy, 0, H); fl.addColorStop(0, hs(pc.l - 10)); fl.addColorStop(1, hs(pc.l - 22)); x.fillStyle = fl; x.fillRect(0, fy, W, H - fy);
      x.fillStyle = `hsla(${pc.h},${pc.s}%,${pc.l + 25}%,0.6)`; x.fillRect(0, fy - 1, W, Math.max(2, H * 0.002));
      fillTex(x, W, H, texOf(ctx, "concrete-fine"), { scale: 1.4, alpha: 0.12, mode: "multiply" });
    });
    return [
      { id: "bg", depth: 0.4, tags: ["bg"], draw: (c, st) => { c.globalAlpha = 0.3 + 0.7 * st.light; bg.draw(c); c.globalAlpha = 1; } },
      { id: "pulse", depth: 0.6, tags: ["bg"], draw: (c, st) => { const rr = Math.max(R.w, R.h) * 0.72, my = R.y + R.h * 0.5; c.save(); c.lineWidth = Math.max(2, W * 0.004); for (let i = 0; i < 3; i++) { const u = ((st.t * 0.35 + i / 3) % 1), a = (1 - u) * 0.55 * st.light; c.strokeStyle = `hsla(${pc.h},${pc.s}%,${Math.min(95, pc.l + 32)}%,${a})`; c.beginPath(); c.arc(cx, my, rr * (1.0 + u * 0.9), 0, TAU); c.stroke(); } c.restore(); } },
      { id: "fx-back", depth: 0.7, tags: ["bg"], draw: (c, st) => kitFx2(ctx, c, st, "back", { noLeaves: true }) },
      { id: "floor", depth: 1, draw: (c, st) => { drawGroundShadow(mk, c, P, R, { lightDir: -1, k: 0.16, len: 0.7, strength: 0.75, softness: 0.7 }); contactAO(c, P, R, { strength: 0.8 }); } },
      { id: "product", depth: 1 },
      { id: "fx-front", depth: 1.2, draw: (c, st) => kitFx2(ctx, c, st, "front") },
    ];
  },
  onProduct(c, st, ctx) { const { mk, P, R } = ctx, K = (ctx.cache ||= {}); K.a ||= buildRim(mk, P, R, { color: "255,255,255", side: -1, width: 0.009 }); drawRim(c, K.a, R, 0.35 * st.light); },
  drawText(c, st, ctx) { const pc = popColor(kitOf(ctx), ctx.traits), dark = pc.l > 62; drawTitleBlock(c, st, ctx, { fill: () => (dark ? "#1b1410" : "#ffffff"), lh: 1.0, shadow: dark ? null : { color: "rgba(0,0,0,0.25)", dx: 0.02, dy: 0.03 }, subFont: (l) => (s) => `600 ${s}px ${l === "ar" ? F.uiAr : F.ui}`, subFill: dark ? "rgba(27,20,16,0.85)" : "rgba(255,255,255,0.9)", subScale: 0.28, subDy: 1.2, subSpacing: 0.12 }); },
  drawCta(c, st, ctx) { const pc = popColor(kitOf(ctx), ctx.traits), dark = pc.l > 62; ctaDraw(c, st, ctx, "skew", { a: dark ? "27,20,16" : "255,255,255", text: dark ? "#fff" : "#1b1410", glow: "0,0,0" }); },
  motion: [{ trans: ["wipe", "slide", "zoom"], shots: [
    SH("open", camP.pushDy(1.3, 1.0, 0.0), { reveal: true, text: textIn(0.5, 0.9) }),
    SH("hero", camP.truck(1.1, -0.07, 0.07), { text: () => 1, sweep: (u) => clamp((u - 0.1) / 0.65) }),
    SH("detail", camP.focus("focusA", 1.15, 1.75, 0.95), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) }),
    SH("close", camP.push(1.0, 1.06), { text: () => 1, cta: textIn(0, 0.3), sweep: () => -1 })],
    extra: [SH("macro", camP.focus("focusC", 1.2, 1.7, 0.95), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) })] }],
};

/* ================= 5) طاولة (tabletop): مشهد حياتي دافئ بخامات وضوء نافذة وعمق أمامي ================= */
const tabletop = {
  ...base, id: "tabletop", label: "Lifestyle Tabletop", textLum: 0.92,
  palette: (t, v, n, o) => ({ ...palette(o.kit || KITS.perfume_incense), vignette: 0.55 }),
  layouts(kind) {
    if (kind === "tall") return [lay("table", { cx: 0.5, baseY: 0.78, maxH: 0.5, maxW: 0.9 }, T(0.5, 0.1, 0.9, 0.11, "center"), { x: 0.5, y: 0.94 })];
    if (kind === "land") return [lay("table", { cx: 0.68, baseY: 0.84, maxH: 0.7, maxW: 0.42 }, T(0.07, 0.38, 0.4, 0.2, "left"), { x: 0.27, y: 0.76 }, 1)];
    return [lay("table", { cx: 0.5, baseY: 0.8, maxH: 0.6, maxW: 0.78 }, T(0.5, 0.11, 0.84, 0.08, "center"), { x: 0.5, y: 0.945 })];
  },
  titleText: (t) => t,
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.serifAr}` : `600 ${s}px ${F.serifEn}`),
  fitTitle(c, title, lang, box, W) { return fitBox(c, title, this.titleFont(lang), box, { max: W * 0.11, min: W * 0.07, maxLines: 2, lh: 1.05, spacing: 0 }); },
  layers(ctx) {
    const { mk, W, H, P, R } = ctx, k = kitOf(ctx), fy = R.baseY - H * 0.2, cx = R.x + R.w * 0.5, refl = buildReflection(mk, P, { depth: 0.2, strength: 0.18, blur: 3 });
    const bg = staticLayer(mk, W, H, (x) => {
      x.fillStyle = k.wallBase; x.fillRect(0, 0, W, H); fillTex(x, W, H, texOf(ctx, k.wallTex), { scale: 1.2, alpha: 0.75, mode: "multiply" });
      { const bl = blurred(mk, x.canvas, W * 0.012); x.drawImage(bl, -bl.pad, -bl.pad); }
      const wl = x.createLinearGradient(0, 0, W, fy); wl.addColorStop(0, `rgba(${k.key},0.42)`); wl.addColorStop(0.6, "rgba(0,0,0,0.1)"); wl.addColorStop(1, "rgba(0,0,0,0.55)"); x.fillStyle = wl; x.fillRect(0, 0, W, fy);
      x.save(); x.globalCompositeOperation = "lighter"; softbox(x, cx - W * 0.2, R.y + R.h * 0.3, W * 0.5, H * 0.4, k.key, 0.3); x.restore();
      x.drawImage(texturedFloor(mk, W, H, fy, texOf(ctx, k.floor), { tint: k.floorTint, fogTop: 0.45, fogMid: 0.2, fogBot: 0.3, scale: 0.9, horizon: 0.3, lightX: cx, light: k.key, lightA: 0.45 }), 0, 0);
      const tt = x.createLinearGradient(0, 0, 0, H * 0.2); tt.addColorStop(0, "rgba(0,0,0,0.55)"); tt.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = tt; x.fillRect(0, 0, W, H * 0.2);
    });
    return [
      { id: "bg", depth: 0.4, tags: ["bg"], draw: (c, st) => { c.globalAlpha = 0.3 + 0.7 * st.light; bg.draw(c); c.globalAlpha = 1; } },
      { id: "window", depth: 0.5, tags: ["bg"], draw: (c, st) => { softFill(c, W, H, W * 0.025, (x) => { x.fillStyle = `rgb(${k.key})`; x.translate(W * 0.25 + Math.sin(st.t * 0.3) * W * 0.05, 0); x.rotate(-0.4); x.fillRect(-W * 0.1, -H * 0.2, W * 0.2, H * 1.5); }, { alpha: 0.18 * st.light, comp: "lighter" }); } },
      { id: "fx-back", depth: 0.6, tags: ["bg"], draw: (c, st) => kitFx2(ctx, c, st, "back", { leafX: 0.55, smoke: 0.16 }) },
      { id: "floor", depth: 1, draw: (c, st) => { drawReflection(c, refl, P, R, 0.5 * clamp(st.reveal * st.light)); drawGroundShadow(mk, c, P, R, { lightDir: 1, k: 0.16, len: 0.55, strength: 0.8, softness: 1.5 }); contactAO(c, P, R, { strength: 0.85 }); } },
      { id: "product", depth: 1 },
      { id: "fx-front", depth: 1.15, draw: (c, st) => kitFx2(ctx, c, st, "front") },
      { id: "fg-bokeh", depth: 1.6, draw: (c, st) => bokehFG(mk, c, st.t, W, H, { color: k.accent, n: 6, alpha: 0.2 * st.light, zone: "bottom", seed: 41 }) },
    ];
  },
  onProduct(c, st, ctx) { const { mk, P, R } = ctx, k = kitOf(ctx), K = (ctx.cache ||= {}); K.a ||= buildRim(mk, P, R, { color: k.key, side: -1, width: 0.011 }); drawRim(c, K.a, R, 0.45 * st.light); glint(mk, c, P, R, st.sweep, { color: k.key, width: 0.05, strength: 0.22, lum: ctx.traits.lum, cap: 0.24 }); },
  drawText(c, st, ctx) { const k = kitOf(ctx); drawTitleBlock(c, st, ctx, { fill: titleFill(k), shadow: { color: "rgba(0,0,0,0.55)", dx: 0.03, dy: 0.05 }, lh: 1.05, subFont: (l) => (s) => `500 ${s}px ${l === "ar" ? F.uiAr : F.ui}`, subFill: "#fff", subScale: 0.34, subDy: 1.2, subSpacing: 0.18 }); },
  drawCta(c, st, ctx) { const k = kitOf(ctx); ctaDraw(c, st, ctx, "tag", { a: k.accent, b: k.accent, text: "#241608", glow: k.accent }); },
  motion: [{ trans: ["cross", "slide", "dip"], shots: [
    SH("open", camP.pushDy(1.15, 1.0, 0.03), { reveal: true, text: textIn(0.7, 1) }),
    SH("hero", camP.truck(1.04, 0.05, -0.05), { text: () => 1, sweep: (u) => clamp((u - 0.1) / 0.65) }),
    SH("detail", camP.focus("focusA", 1.15, 1.8, 0.95), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) }),
    SH("close", camP.push(1.0, 1.06), { text: () => 1, cta: textIn(0, 0.3), sweep: () => -1 })],
    extra: [SH("macro", camP.focus("focusB", 1.2, 1.7, 0.95), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) })] }],
};

/* ================= 6) فاترينة (showcase): مجوهرات/ساعات — مخمل وبقعة ضوء وبريق ================= */
const showcase = {
  ...base, id: "showcase", label: "Jewel Showcase", textLum: 0.9,
  palette: (t, v, n, o) => ({ ...palette(o.kit || KITS.jewelry), vignette: 0.7 }),
  layouts(kind) {
    if (kind === "tall") return [lay("show", { cx: 0.5, baseY: 0.62, maxH: 0.42, maxW: 0.8 }, T(0.5, 0.84, 0.8, 0.05, "center"), { x: 0.5, y: 0.935 })];
    if (kind === "land") return [lay("show", { cx: 0.68, baseY: 0.74, maxH: 0.6, maxW: 0.34 }, T(0.07, 0.4, 0.42, 0.2, "left"), { x: 0.27, y: 0.78 }, 1)];
    return [lay("show", { cx: 0.5, baseY: 0.66, maxH: 0.5, maxW: 0.55 }, T(0.5, 0.865, 0.8, 0.06, "center"), { x: 0.5, y: 0.945 })];
  },
  titleText: (t, l) => (l === "ar" ? t : t.toUpperCase()),
  titleFont: (l) => (s) => (l === "ar" ? `700 ${s}px ${F.serifAr}` : `600 ${s}px ${F.cinzel}`),
  fitTitle(c, title, lang, box, W) { return fitBox(c, this.titleText(title, lang), this.titleFont(lang), box, { max: W * (lang === "ar" ? 0.078 : 0.05), min: W * (lang === "ar" ? 0.045 : 0.03), maxLines: 1, lh: 1.1, spacing: lang === "ar" ? 0 : 0.2 }); },
  layers(ctx) {
    const { mk, W, H, P, R } = ctx, k = kitOf(ctx), cx = R.x + R.w * 0.5, standY = R.baseY, fy = standY + H * 0.05, refl = buildReflection(mk, P, { depth: 0.18, strength: 0.4, blur: 1.6 });
    const bg = staticLayer(mk, W, H, (x) => {
      x.fillStyle = k.wallBase; x.fillRect(0, 0, W, H); fillTex(x, W, H, texOf(ctx, k.wallTex), { scale: 1.1, alpha: 0.7, mode: "multiply" });
      const g = x.createRadialGradient(cx, R.y + R.h * 0.4, 0, cx, R.y + R.h * 0.4, W * 0.75); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.75)"); x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.save(); x.globalCompositeOperation = "lighter"; softbox(x, cx, R.y + R.h * 0.45, W * 0.38, H * 0.32, k.key, 0.38); softbox(x, cx, standY + H * 0.04, W * 0.5, H * 0.07, k.key, 0.3); x.restore();
      x.drawImage(texturedFloor(mk, W, H, fy, texOf(ctx, k.floor), { tint: k.floorTint, fogTop: 0.5, fogMid: 0.5, fogBot: 0.7, scale: 1.0, horizon: 0.2, lightX: cx, light: k.key, lightA: 0.55 }), 0, 0);
      scrim(x, W, H, H * 0.78, 0.55);
    });
    const stand = texturedPlinth(mk, W, H, cx, standY, Math.max(R.w * 1.4, W * 0.3), texOf(ctx, "metal-dark"), { h: H * 0.035, edge: k.accent });
    return [
      { id: "bg", depth: 0.4, tags: ["bg"], draw: (c, st) => { c.globalAlpha = 0.25 + 0.75 * st.light; bg.draw(c); c.globalAlpha = 1; } },
      { id: "key", depth: 0.5, tags: ["bg"], draw: (c, st) => keyAnim(ctx, c, st, cx, R.y + R.h * 0.4, W * 0.2, H * 0.2, 0.1) },
      { id: "fx-back", depth: 0.7, tags: ["bg"], draw: (c, st) => kitFx2(ctx, c, st, "back") },
      { id: "stand", depth: 1, draw: (c) => c.drawImage(stand, 0, 0) },
      { id: "floor", depth: 1, draw: (c, st) => { c.save(); c.beginPath(); c.rect(cx - R.w, standY - R.h * 0.1, R.w * 2, R.h * 0.2); c.clip(); drawReflection(c, refl, P, R, 0.5 * clamp(st.reveal * st.light)); c.restore(); drawGroundShadow(mk, c, P, R, { lightDir: -1, k: 0.1, len: 0.3, strength: 0.9, softness: 1 }); contactAO(c, P, R, { strength: 0.9 }); } },
      { id: "product", depth: 1 },
      { id: "fx-front", depth: 1.2, draw: (c, st) => kitFx2(ctx, c, st, "front") },
    ];
  },
  onProduct(c, st, ctx) { const { mk, P, R } = ctx, k = kitOf(ctx), K = (ctx.cache ||= {}); K.a ||= buildRim(mk, P, R, { color: k.key, side: -1, width: 0.012 }); drawRim(c, K.a, R, 0.5 * st.light); glint(mk, c, P, R, st.sweep, { color: "255,244,220", width: 0.05, strength: 0.3, lum: ctx.traits.lum, cap: 0.3 }); },
  drawText(c, st, ctx) { const k = kitOf(ctx); drawTitleBlock(c, st, { ...ctx, sub: "" }, { fill: titleFill(k), glow: `rgba(${k.accent},0.3)`, glowBlur: 0.2, lh: 1.1, subFont: (l) => (s) => `600 ${s}px ${F.cinzel}`, subFill: "#fff", subScale: 0.4, subDy: 1.3 }); },
  drawCta(c, st, ctx) { const k = kitOf(ctx); ctaDraw(c, st, ctx, "lines", { a: k.accent, text: "#201409", glow: k.accent }); },
  motion: [{ trans: ["dip", "zoom", "dip"], shots: [
    SH("open", camP.pushDy(1.25, 1.0, -0.03), { reveal: true, text: textIn(0.7, 1) }),
    SH("hero", camP.orbit(1.0, 1.1, 0.015), { text: () => 1, sweep: (u) => clamp((u - 0.15) / 0.6) }),
    SH("detail", camP.focus("focusA", 1.25, 2.0, 0.95), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) }),
    SH("close", camP.pushDy(1.1, 1.0, 0.0), { text: () => 1, cta: textIn(0, 0.3), sweep: (u) => (u > 0.2 && u < 0.7 ? (u - 0.2) / 0.5 : -1) })],
    extra: [SH("macro", camP.focus("focusB", 1.3, 2.0, 0.95), { text: () => 0, sweep: (u) => clamp((u - 0.1) / 0.8) })] }],
};

/* ================= 7) صورة أصلية (photo): يحفظ صورة التاجر كخلفية سينمائية عندما يكون القص مبتوراً ================= */
const photo = {
  ...base, id: "photo", label: "Original Photo Composition", textLum: 0.9,
  palette: (t, v, n, o) => ({ ...palette(o.kit || KITS.perfume_incense), vignette: 0.6 }),
  layouts: studio.layouts, titleText: studio.titleText, titleFont: studio.titleFont, fitTitle: studio.fitTitle,
  layers(ctx) {
    const { mk, W, H, R } = ctx, k = kitOf(ctx), im = ctx.original; if (!im) throw new Error("photo direction needs opts.original");
    const bg = staticLayer(mk, W, H, (x) => {
      const mw = W * 0.07, mh = H * 0.07, tw = W + mw * 2, th = H + mh * 2, s = Math.max(tw / im.width, th / im.height), dw = im.width * s, dh = im.height * s;
      x.drawImage(im, -mw + (tw - dw) / 2, -mh + (th - dh) / 2, dw, dh);
      x.save(); x.globalCompositeOperation = "soft-light"; const g = x.createLinearGradient(0, -mh, 0, H + mh); g.addColorStop(0, `rgba(${k.fill},0.5)`); g.addColorStop(1, `rgba(${k.key},0.5)`); x.fillStyle = g; x.fillRect(-mw, -mh, tw, th); x.restore();
      scrim(x, W, H, H * 0.7, 0.62);
    }, 0.07);
    return [
      { id: "bg", depth: 0.8, tags: ["bg"], draw: (c, st) => { c.globalAlpha = 0.3 + 0.7 * st.light; bg.draw(c); c.globalAlpha = 1; } },
      { id: "key", depth: 0.9, draw: (c, st) => keyAnim(ctx, c, st, W * 0.5, H * 0.4, W * 0.3, H * 0.3, 0.12) },
      { id: "fx", depth: 1.1, draw: (c, st) => particles(ctx.mk, c, st.t, W, H, { n: 22, seed: 6, color: k.accent, rise: 0.012, size: [0.7, 2.2], alpha: [0.1, 0.45], bokeh: 0.1 }) },
    ];
  },
  onProduct() {},
  drawText: studio.drawText, drawCta: studio.drawCta,
  motion: [{ trans: ["cross", "slide", "cross"], shots: [
    SH("open", camP.pushDy(1.0, 1.1, 0.02), { reveal: true, text: textIn(0.7, 1) }),
    SH("hero", camP.truck(1.08, -0.04, 0.04), { text: () => 1 }),
    SH("detail", camP.push(1.1, 1.22), { text: () => 1 }),
    SH("close", camP.push(1.12, 1.0), { text: () => 1, cta: textIn(0, 0.3) })],
    extra: [SH("macro", camP.truck(1.15, 0.05, -0.05), { text: () => 1 })] }],
};

export const DIRECTIONS = { studio, editorial, architect, pop, tabletop, showcase, photo };

/** أدوات مشتركة لطبقة المخرج (directions2.js) — لا تغيّر سلوك الأنماط الحالية */
export const _H = { texOf, kitOf, kitFx2, softbox, fillTex, base, lay, palette, scrim, titleFill, commonDetail, drawGroundShadow, contactAO, silhouetteLayer, block, keyAnim };

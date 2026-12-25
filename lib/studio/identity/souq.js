import { clamp, lerp, ease, rng, tint, productRect, drawProduct, grainTile, overlayGrain, fitText, drawLines, kindOf, hsl, TAU } from "./core.js";

/* السوق الحي: ألوان صلبة جريئة، أشعة، أنصاف ألوان، ملصق بحافة بيضاء وظل صلب، نص ضخم، قطع سريعة بانتقال لوحي. */
export const SOUQ_FONTS = { ar: '"ZLalezar","ZahlaArabicBold",sans-serif', en: '"ZahlaArchivo","ZahlaEnglishBold",sans-serif' };
const INK = "#1c1033";
function fitH(P, maxW, maxH) { const bw = (P.bb.x1 - P.bb.x0) * P.w, bh = (P.bb.y1 - P.bb.y0) * P.h; return Math.min(maxH, maxW * bh / bw); }
function outline(mk, P, rpx) { // حافة ملصق بيضاء حول شكل المنتج الحقيقي
  const pad = Math.ceil(rpx * 2), c = mk(P.w + pad * 2, P.h + pad * 2), x = c.getContext("2d"), sil = P.silWhite || (P.silWhite = tint(mk, P.img, "#fff"));
  for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU; x.drawImage(sil, pad + Math.cos(a) * rpx, pad + Math.sin(a) * rpx); }
  c.pad = pad; return c;
}

export function buildSouq(mk, P, o) {
  const { W, H, lang = "ar", title, cta, detailLabel } = o, kind = kindOf(W, H), ar = lang === "ar";
  const F = ar ? SOUQ_FONTS.ar : SOUQ_FONTS.en, tile = grainTile(mk, 21);
  // لوحة ألوان من المنتج: المنتج الداكن/المحايد ← خلفية صفراء؛ الملوّن ← مكمّله
  const palettes = (() => { const h = o.neutral ? (o.dark ? 48 : 350) : (o.hue + 160) % 360, s = 0.92; return [
    { bg: hsl(h, s, o.neutral && o.dark ? 0.55 : 0.5), ray: hsl(h, s, o.neutral && o.dark ? 0.62 : 0.57), dot: hsl(h, s, 0.4), pop: "#ffe14d", pop2: "#ff3d71" },
    { bg: hsl(h + 200, 0.85, 0.48), ray: hsl(h + 200, 0.85, 0.55), dot: hsl(h + 200, 0.85, 0.36), pop: "#ffe14d", pop2: "#ff7a1a" },
    { bg: hsl(h + 100, 0.8, 0.46), ray: hsl(h + 100, 0.8, 0.53), dot: hsl(h + 100, 0.8, 0.34), pop: "#fff35c", pop2: "#ff3d71" },
  ]; })();
  const Lx = { tall: { cx: 0.5, base: 0.69, maxH: 0.42, maxW: 0.6 }, port: { cx: 0.5, base: 0.68, maxH: 0.42, maxW: 0.72 }, sq: { cx: 0.5, base: 0.67, maxH: 0.4, maxW: 0.62 }, land: { cx: 0.3, base: 0.82, maxH: 0.7, maxW: 0.4 } }[kind];
  const sticker = outline(mk, P, P.w * 0.014);
  const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };

  function backdrop(c, pal, { spin = 0, cx = W * Lx.cx, cy = H * (Lx.base - Lx.maxH * 0.5), dots = true, conf = 0, circle = 1 }) {
    c.fillStyle = pal.bg; c.fillRect(0, 0, W, H);
    const n = 28, R = Math.hypot(W, H); c.fillStyle = pal.ray; for (let i = 0; i < n; i += 2) { const a0 = spin + (i / n) * TAU, a1 = spin + ((i + 1) / n) * TAU; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R); c.lineTo(cx + Math.cos(a1) * R, cy + Math.sin(a1) * R); c.closePath(); c.fill(); }
    if (dots) { c.fillStyle = pal.dot; const step = W / 26; for (let y = H * 0.5; y < H + step; y += step) for (let x = ((Math.round(y / step) % 2) ? step / 2 : 0); x < W + step; x += step) { const k = clamp((y - H * 0.5) / (H * 0.5)); const r = step * 0.42 * k * (0.6 + 0.4 * Math.abs(Math.sin(x * 0.01))); if (r > 0.6) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); } } }
    if (circle) { c.fillStyle = "rgba(255,255,255,0.20)"; c.beginPath(); c.arc(cx, cy + H * 0.02, W * 0.36 * circle, 0, TAU); c.fill(); c.strokeStyle = "rgba(255,255,255,0.75)"; c.lineWidth = W * 0.008; c.beginPath(); c.arc(cx, cy + H * 0.02, W * 0.36 * circle, 0, TAU); c.stroke(); }
    const r = rng(9); for (let i = 0; i < 26; i++) { const x = r() * W, y = r() * H, s = W * (0.012 + r() * 0.016), col = [pal.pop, pal.pop2, "#fff", INK][i % 4], ph = r() * 6; const yy = (y + conf * H * (0.3 + r() * 0.5)) % H; c.save(); c.translate(x, yy); c.rotate(ph + conf * 4); c.fillStyle = col; if (i % 3 === 0) c.fillRect(-s, -s / 3, s * 2, s * 0.66); else if (i % 3 === 1) { c.beginPath(); c.arc(0, 0, s * 0.6, 0, TAU); c.fill(); } else { c.beginPath(); c.moveTo(0, -s); c.lineTo(s, s); c.lineTo(-s, s); c.closePath(); c.fill(); } c.restore(); }
  }
  function stickerProduct(c, R, { rot = -0.07, scale = 1, a = 1 } = {}) {
    const sc = R.h / P.h, pad = sticker.pad * sc, bx = R.x + R.w * P.base.cx, by = R.baseY;
    c.save(); c.globalAlpha = a; c.translate(bx, by); c.rotate(rot); c.scale(scale, scale); c.translate(-bx, -by);
    const off = W * 0.016; c.save(); c.globalAlpha = a * 0.9; const sh = P.silInk || (P.silInk = tint(mk, sticker, INK)); c.drawImage(sh, R.x - pad + off, R.y - pad + off, sticker.width * sc, sticker.height * sc); c.restore();
    c.drawImage(sticker, R.x - pad, R.y - pad, sticker.width * sc, sticker.height * sc); c.drawImage(P.img, R.x, R.y, R.w, R.h); c.restore();
  }
  function banner(c, text, { y, rot = -0.06, a = 1, slide = 0, col = INK, ink = "#fff", pop = "#ffe14d", size = 1 }) {
    const f = fitText(c, text, `{s}px ${F}`, W * (kind === "land" ? 0.46 : 0.86), (kind === "land" ? H * 0.15 : W * 0.125) * size, W * 0.05, 2), bh = f.lines.length * f.size * 1.08 + f.size * 0.55, cx = kind === "land" ? W * 0.74 : W / 2;
    if (kind !== "land") y = Math.max(y, bh / 2 + H * 0.02);
    c.save(); c.globalAlpha = a; c.translate(cx + slide * W, y); c.rotate(rot); c.fillStyle = pop; c.fillRect(-W, -bh / 2 + W * 0.014, W * 2, bh); c.fillStyle = col; c.fillRect(-W, -bh / 2, W * 2, bh);
    c.font = `${f.size}px ${F}`; c.textAlign = "center"; c.textBaseline = "alphabetic"; const ty = -bh / 2 + f.size * 0.95; c.fillStyle = pop; drawLines(c, f.lines, W * 0.008, ty + W * 0.008, f.size, 1.08); c.fillStyle = ink; drawLines(c, f.lines, 0, ty, f.size, 1.08); c.restore(); return bh;
  }
  function marquee(c, text, y, t, pal, rot = 0.03) { const s = Math.round(W * 0.034); c.save(); c.translate(W / 2, y); c.rotate(rot); c.fillStyle = INK; c.fillRect(-W, -s * 0.95, W * 2, s * 1.9); c.font = `${s}px ${F}`; c.fillStyle = "#fff"; c.textBaseline = "middle"; c.textAlign = "left"; const unit = `${text}  •  `, uw = c.measureText(unit).width, off = -((t * W * 0.18) % uw); for (let x = off - W; x < W; x += uw) c.fillText(unit, x, s * 0.05); c.restore(); }
  function ctaBtn(c, t, pal, { a = 1, pulse = 0 } = {}) {
    const s = Math.round(W * (kind === "land" ? 0.034 : 0.062)), cx = kind === "land" ? W * 0.74 : W / 2, cy = kind === "land" ? H * 0.72 : H * 0.855; c.font = `${s}px ${F}`; const tw = c.measureText(cta).width, pw = tw + s * 2.4, ph = s * 2, k = 1 + pulse * 0.07;
    c.save(); c.globalAlpha = a; c.translate(cx, cy); c.rotate(-0.04); c.scale(k, k); c.fillStyle = INK; rr(c, -pw / 2 + W * 0.012, -ph / 2 + W * 0.012, pw, ph, ph * 0.28); c.fill(); c.fillStyle = pal.pop; rr(c, -pw / 2, -ph / 2, pw, ph, ph * 0.28); c.fill(); c.lineWidth = W * 0.006; c.strokeStyle = INK; c.stroke();
    c.fillStyle = INK; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(cta, 0, s * 0.08); c.restore();
  }
  function placeProduct(scale = 1, dx = 0, dy = 0) { const h = fitH(P, W * Lx.maxW, H * Lx.maxH) * scale; return productRect(P, { cx: W * Lx.cx + dx, baseY: H * Lx.base + dy, h }); }
  const bannerY = kind === "land" ? H * 0.3 : H * 0.12;

  const poster = (c) => { const pal = palettes[0]; backdrop(c, pal, { spin: 0.2 }); const R = placeProduct(); stickerProduct(c, R); banner(c, title, { y: bannerY }); marquee(c, title, kind === "land" ? H * 0.95 : H * 0.955, 0, pal); ctaBtn(c, 0, pal); overlayGrain(c, tile, W, H, 0.04, "soft-light"); };
  const scenes = [
    { dur: 2.6, name: "punch", draw: (c, u, t) => { const pal = palettes[0]; backdrop(c, pal, { spin: t * 0.9, conf: t * 0.05, circle: ease.out(u * 2) }); const R = placeProduct(ease.back(clamp(u * 1.6)), 0, 0); stickerProduct(c, R, { rot: lerp(-0.5, -0.07, ease.out(clamp(u * 1.5))), a: clamp(u * 6) }); banner(c, title, { y: bannerY, slide: lerp(1.3, 0, ease.back(clamp((u - 0.25) / 0.4))) }); marquee(c, title, H * 0.955, t, pal); } },
    { dur: 3.0, name: "bounce", draw: (c, u, t) => { const pal = palettes[0]; backdrop(c, pal, { spin: 2.3 + t * 0.5, conf: t * 0.06 }); const bob = Math.sin(t * 4.2) * H * 0.012, R = placeProduct(lerp(1.0, 1.12, ease.inOut(u)), 0, bob); stickerProduct(c, R, { rot: -0.07 + Math.sin(t * 2.6) * 0.05 }); banner(c, title, { y: bannerY, rot: -0.06 + Math.sin(t * 2) * 0.012 }); marquee(c, title, H * 0.955, t + 3, pal); } },
    { dur: 3.6, name: "lens", draw: (c, u, t) => { const pal = palettes[1], D = o.detail, d = W * 0.78, cx = W / 2, cy = H * (kind === "land" ? 0.5 : 0.46); backdrop(c, pal, { spin: -t * 0.5, cx, cy, circle: 0, dots: true }); const zoom = lerp(1.0, 1.15, ease.inOut(u)), sc = ease.back(clamp(u * 3)); c.save(); c.translate(cx, cy); c.scale(sc, sc); c.fillStyle = INK; c.beginPath(); c.arc(W * 0.016, W * 0.016, d / 2, 0, TAU); c.fill(); c.fillStyle = "#fff"; c.beginPath(); c.arc(0, 0, d / 2 + W * 0.014, 0, TAU); c.fill(); c.save(); c.beginPath(); c.arc(0, 0, d / 2, 0, TAU); c.clip(); const side = Math.max(D.w, D.h) / zoom; c.drawImage(P.img, D.x + (D.w - side) / 2, D.y + (D.h - side) / 2, side, side, -d / 2, -d / 2, d, d); c.restore(); c.strokeStyle = pal.pop; c.lineWidth = W * 0.012; c.setLineDash([W * 0.04, W * 0.03]); c.lineDashOffset = -t * W * 0.1; c.beginPath(); c.arc(0, 0, d / 2 + W * 0.045, 0, TAU); c.stroke(); c.restore(); if (detailLabel) banner(c, detailLabel, { y: cy + d / 2 + H * (kind === "land" ? 0.07 : 0.1), rot: 0.05, slide: lerp(-1.3, 0, ease.back(clamp((u - 0.2) / 0.4))), size: 0.75, col: pal.pop2 }); } },
    { dur: 2.8, name: "type", draw: (c, u, t) => { const pal = palettes[2]; backdrop(c, pal, { spin: t * 0.3, conf: t * 0.04, circle: 0.9 }); const f = fitText(c, title, `{s}px ${F}`, W * 1.5, W * 0.42, W * 0.18, 1); c.save(); c.font = `${f.size}px ${F}`; c.textAlign = "center"; c.textBaseline = "alphabetic"; c.lineWidth = W * 0.007; c.strokeStyle = "rgba(255,255,255,0.8)"; c.fillStyle = "rgba(255,255,255,0.0)"; for (let i = 0; i < 4; i++) { const y = H * (0.2 + i * 0.2), dir = i % 2 ? 1 : -1; c.strokeText(f.lines[0], W / 2 + dir * ((t * W * 0.12) % (W * 0.6)) - dir * W * 0.2, y); } c.restore(); const R = placeProduct(lerp(0.85, 1.08, ease.out(u)), lerp(-W * 0.45, 0, ease.out(clamp(u * 1.4))), 0); stickerProduct(c, R, { rot: lerp(-0.3, -0.05, ease.out(u)) }); marquee(c, title, H * 0.955, t + 6, pal, -0.03); } },
    { dur: 3.0, name: "cta", draw: (c, u, t) => { const pal = palettes[0]; backdrop(c, pal, { spin: 1 + t * 1.4, conf: t * 0.18, circle: 1.1 }); const R = placeProduct(1.04 + Math.abs(Math.sin(t * 3.4)) * 0.04, 0, -Math.abs(Math.sin(t * 3.4)) * H * 0.018); stickerProduct(c, R, { rot: -0.06 }); banner(c, title, { y: bannerY, size: 0.9 }); marquee(c, title, H * 0.955, t + 9, pal); ctaBtn(c, t, pal, { a: ease.out(clamp(u * 4)), pulse: Math.abs(Math.sin(t * 5)) }); } },
  ];
  const mk1 = (idx) => (c, k) => { const pal = palettes[(idx + 1) % 3], s = W * 0.25, L = k < 0.5 ? -s : lerp(-s, W + s, (k - 0.5) * 2), Rr = k < 0.5 ? lerp(-s, W + s, k * 2) : W + s; c.fillStyle = INK; c.beginPath(); c.moveTo(L + s, 0); c.lineTo(Rr + s, 0); c.lineTo(Rr, H); c.lineTo(L, H); c.closePath(); c.fill(); c.fillStyle = pal.pop; c.beginPath(); c.moveTo(L + s * 1.0 - W * 0.04, 0); c.lineTo(L + s, 0); c.lineTo(L, H); c.lineTo(L - W * 0.04, H); c.closePath(); if (k > 0.5) c.fill(); };
  return { id: "souq", poster, scenes, trans: scenes.slice(1).map((_, i) => mk1(i)), transDur: 0.36, bpm: 118, mood: "bright", music: { bpm: 118, drums: true, chords: [[261.63, 329.63, 392], [220, 261.63, 329.63], [174.61, 220, 261.63], [196, 246.94, 293.66]] } };
}

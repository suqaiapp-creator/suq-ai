import { clamp, lerp, ease, rng, blurred, tint, productRect, drawProduct, grainTile, overlayGrain, fitText, drawLines, kindOf, TAU } from "./core.js";

/* المجلة: ضوء نافذة ناعم على جدار وسطح طبيعي، ظل اتجاهي طويل، شبكة تحريرية ونص أنيق، حركة هادئة. */
export const MAG_FONTS = { ar: '"ZahlaAmiriReg","ZahlaArabicRegular",serif', en: '"ZahlaAmiriReg","ZahlaEnglishRegular",serif', ui: '"ZahlaTajawalMd","ZahlaArabicRegular",sans-serif' };
const INK = "#2b2118", MUTED = "rgba(43,33,24,0.62)";
function fitH(P, maxW, maxH) { const bw = (P.bb.x1 - P.bb.x0) * P.w, bh = (P.bb.y1 - P.bb.y0) * P.h; return Math.min(maxH, maxW * bh / bw); }

export function buildMagazine(mk, P, o) {
  const { W, H, lang = "ar", title, cta, detailLabel } = o, kind = kindOf(W, H), ar = lang === "ar", dir = ar ? 1 : -1; // dir=1: النص يميناً والمنتج يساراً
  const F = ar ? MAG_FONTS.ar : MAG_FONTS.en, UI = MAG_FONTS.ui, tile = grainTile(mk, 31, 256, 22);
  const warm = o.neutral ? [236, 227, 212] : [236, 227, 212];
  const surf = kind === "land" ? 0.72 : 0.68;
  const Lx = { tall: { cx: 0.5, maxH: 0.5, maxW: 0.8 }, port: { cx: 0.5, maxH: 0.42, maxW: 0.68 }, sq: { cx: 0.5 - 0.22 * dir, maxH: 0.55, maxW: 0.38 }, land: { cx: 0.5 - 0.2 * dir, maxH: 0.55, maxW: 0.34 } }[kind];
  const soft = blurred(mk, P.sil, P.w * 0.02), mid = blurred(mk, P.sil, P.w * 0.006);
  const woodStreaks = (() => { const c = mk(W, Math.ceil(H * (1 - surf)) + 4), x = c.getContext("2d"), r = rng(3); for (let i = 0; i < 90; i++) { const y = r() * c.height, a = 0.03 + r() * 0.05; x.fillStyle = r() > 0.5 ? `rgba(90,62,34,${a})` : `rgba(255,248,235,${a})`; x.fillRect(0, y, W, 0.6 + r() * 2.2 * (y / c.height + 0.4)); } return c; })();
  const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };

  function room(c, { drift = 0, ang = 0.5 }) {
    const sy = H * surf;
    const wall = c.createLinearGradient(0, 0, W, H * 0.6); wall.addColorStop(0, "#f4ede0"); wall.addColorStop(1, "#dcd0bb"); c.fillStyle = wall; c.fillRect(0, 0, W, sy);
    const tb = c.createLinearGradient(0, sy, 0, H); tb.addColorStop(0, "#cdb994"); tb.addColorStop(1, "#a58f6c"); c.fillStyle = tb; c.fillRect(0, sy, W, H - sy);
    c.drawImage(woodStreaks, 0, sy); c.fillStyle = "rgba(60,40,20,0.22)"; c.fillRect(0, sy - 1, W, 3); const eg = c.createLinearGradient(0, sy, 0, sy + H * 0.05); eg.addColorStop(0, "rgba(40,25,10,0.22)"); eg.addColorStop(1, "rgba(40,25,10,0)"); c.fillStyle = eg; c.fillRect(0, sy, W, H * 0.05);
    // بقع ضوء النافذة: على الجدار ثم تنكسر على السطح
    c.save(); c.globalCompositeOperation = "soft-light"; c.filter = `blur(${W * 0.012}px)`; c.fillStyle = "rgba(255,246,222,0.85)";
    const pw = W * 0.2, ph = sy * 0.42, gx = W * (0.5 + 0.16 * -dir) + drift * W, gy = sy * 0.12;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const x = gx + (i - 0.5) * (pw + W * 0.02) - pw / 2, y = gy + j * (ph + W * 0.02); c.beginPath(); c.moveTo(x, y); c.lineTo(x + pw, y + ph * 0.06); c.lineTo(x + pw * 0.96, y + ph); c.lineTo(x - pw * 0.02, y + ph * 0.94); c.closePath(); c.fill(); }
    c.setTransform(1, 0, -ang * dir, 1, 0, 0); c.globalAlpha = 0.9; c.beginPath(); const tx = gx + (ang * dir) * (sy + H * 0.12); const tw = W * 0.4, ty = sy + H * 0.01, th = (H - sy) * 0.85; c.moveTo(tx - tw / 2, ty); c.lineTo(tx + tw / 2, ty); c.lineTo(tx + tw / 2 + W * 0.03, ty + th); c.lineTo(tx - tw / 2 + W * 0.03, ty + th); c.closePath(); c.fill(); c.restore();
    // مضلّل ناعم لعمق
    const dg = c.createLinearGradient(0, 0, 0, H); dg.addColorStop(0, "rgba(255,255,255,0.0)"); dg.addColorStop(1, "rgba(60,40,20,0.18)"); c.fillStyle = dg; c.fillRect(0, 0, W, H);
  }
  function setProduct(c, { scale = 1, cx = W * Lx.cx, shear = 0.6, len = 0.5, a = 1 }) {
    const h = fitH(P, W * Lx.maxW, H * Lx.maxH) * scale, R = productRect(P, { cx, baseY: H * (surf + (1 - surf) * 0.34), h }), sc = R.h / P.h, bx = R.x + R.w * P.base.cx;
    // ظل ساقط اتجاهي (قص + قلب) ناعم، يقوى قرب الملامسة
    const draw = (img, k, alpha) => { c.save(); c.globalAlpha = alpha * a; c.translate(bx, R.baseY); c.transform(1, 0, -shear * dir, -len, 0, 0); const pad = img.pad || 0; c.drawImage(img, R.x - bx - pad * sc, R.y - R.baseY - pad * sc, img.width * sc, img.height * sc); c.restore(); };
    draw(soft, 1, 0.34); draw(mid, 1, 0.22);
    const bw = R.w * P.base.w * 0.7, g = c.createRadialGradient(bx, R.baseY, 0, bx, R.baseY, bw); g.addColorStop(0, `rgba(25,15,5,${0.55 * a})`); g.addColorStop(1, "rgba(25,15,5,0)"); c.save(); c.translate(0, R.baseY); c.scale(1, 0.2); c.translate(0, -R.baseY); c.fillStyle = g; c.fillRect(bx - bw, R.baseY - bw, bw * 2, bw * 2); c.restore();
    drawProduct(c, P, R, { alpha: a });
    // دفء ارتداد من السطح على أسفل المنتج
    c.save(); c.globalAlpha = 0.14 * a; c.globalCompositeOperation = "source-atop"; c.restore();
    return R;
  }
  function textCol(c, { a = 1, k = 1, rise = 0, ctaLine = 1, ctaA = 1, y = null }) {
    const side = kind === "land" || kind === "sq", colX = kind === "land" ? W * (0.5 + 0.27 * dir) : kind === "sq" ? W * (ar ? 0.93 : 0.07) : W * (ar ? 0.9 : 0.1), align = ar ? "right" : "left", mw = kind === "land" ? W * 0.36 : kind === "sq" ? W * 0.37 : W * 0.78;
    const topY = y ?? (kind === "land" ? H * 0.3 : H * (kind === "sq" ? 0.36 : 0.12)), f = fitText(c, title, `{s}px ${F}`, mw, (kind === "land" ? H * 0.13 : kind === "sq" ? W * 0.095 : W * (kind === "tall" ? 0.15 : 0.115)) * k, W * 0.05, 3);
    c.save(); c.textAlign = align; c.textBaseline = "alphabetic"; c.globalAlpha = clamp(a);
    const lblY = topY - f.size * 0.95; c.fillStyle = MUTED; c.fillRect(ar ? colX - W * 0.07 : colX, lblY, W * 0.07, Math.max(2, W * 0.0022));
    c.font = `${f.size}px ${F}`; c.fillStyle = INK; const h = drawLines(c, f.lines, colX, topY + (1 - clamp(a)) * f.size * 0.35 + rise, f.size, 1.08, align);
    const ry = topY + h - f.size * 0.45; c.fillStyle = "rgba(43,33,24,0.28)"; c.fillRect(ar ? colX - mw * 0.55 : colX, ry, mw * 0.55, 1.5);
    if (cta && ctaA > 0.01) { const s = Math.round(W * (kind === "land" ? 0.022 : kind === "sq" ? 0.032 : 0.036)), cy = side ? ry + H * 0.12 : kind === "tall" ? ry + H * 0.055 : H * 0.925, label = cta + (ar ? "  ←" : "  →"); c.globalAlpha = clamp(ctaA); c.font = `${s}px ${UI}`; c.fillStyle = INK; c.textAlign = align; const tw = c.measureText(label).width; c.fillText(label, kind === "land" ? colX : colX, cy); c.fillRect(ar ? colX - tw : colX, cy + s * 0.35, tw * clamp(ctaLine), Math.max(2, W * 0.0024)); }
    c.restore();
  }
  function detailScene(c, u, t) {
    const D = o.detail; room(c, { drift: -0.05 + t * 0.012, ang: 0.5 });
    const R = setProduct(c, { scale: 0.62, cx: W * (0.5 - 0.27 * dir), shear: 0.6, len: 0.4 }); // المنتج يبقى صغيراً (تغيّر التكوين)
    const cw = W * (kind === "land" ? 0.3 : 0.62), chh = cw * 1.12, slide = (1 - ease.out(clamp(u / 0.45))), x0 = W * (0.5 + 0.1 * dir) - cw / 2 + dir * -slide * W * 0.7 * -1, y0 = H * (kind === "land" ? 0.2 : 0.28);
    c.save(); c.translate(x0 + cw / 2, y0 + chh / 2); c.rotate(0.03 * dir); c.shadowColor = "rgba(40,25,10,0.38)"; c.shadowBlur = W * 0.03; c.shadowOffsetY = W * 0.014; c.fillStyle = "#fbf7ef"; rr(c, -cw / 2, -chh / 2, cw, chh, W * 0.006); c.fill(); c.shadowBlur = 0; c.shadowOffsetY = 0;
    const pad = cw * 0.06, iw = cw - pad * 2, ih = iw, zoom = lerp(1, 1.12, ease.inOut(u)); c.save(); rr(c, -iw / 2, -chh / 2 + pad, iw, ih, W * 0.003); c.clip(); const side = Math.max(D.w, D.h) / zoom; c.drawImage(P.img, D.x + (D.w - side) / 2, D.y + (D.h - side) / 2, side, side, -iw / 2, -chh / 2 + pad, iw, ih); c.restore();
    if (detailLabel) { c.fillStyle = INK; c.font = `${Math.round(cw * 0.085)}px ${F}`; c.textAlign = "center"; c.textBaseline = "alphabetic"; c.fillText(detailLabel, 0, chh / 2 - pad * 0.95); } c.restore();
    overlayGrain(c, tile, W, H, 0.04);
  }
  function composeText(c, a, extra) { textCol(c, { a, ...extra }); }
  const poster = (c) => { room(c, { drift: 0.0, ang: 0.5 }); setProduct(c, {}); textCol(c, { a: 1 }); overlayGrain(c, tile, W, H, 0.045); };
  const scenes = [
    { dur: 4.2, name: "wide", draw: (c, u, t) => { room(c, { drift: lerp(-0.06, 0.05, u), ang: 0.5 }); setProduct(c, { scale: lerp(0.8, 0.94, ease.out(u)), shear: lerp(0.35, 0.6, u) }); textCol(c, { a: ease.out(clamp((u - 0.2) / 0.5)), ctaA: 0 }); overlayGrain(c, tile, W, H, 0.045); } },
    { dur: 4.0, name: "detail", draw: detailScene },
    { dur: 3.6, name: "close-up", draw: (c, u, t) => { room(c, { drift: lerp(0.05, 0.12, u), ang: 0.5 }); setProduct(c, { scale: lerp(1.28, 1.4, ease.inOut(u)), cx: W * lerp(0.5 - 0.04 * dir, 0.5, u), shear: lerp(0.75, 1.0, u), len: 0.55 }); textCol(c, { a: 1, k: 0.62, y: H * 0.1, ctaA: 0 }); overlayGrain(c, tile, W, H, 0.045); } },
    { dur: 3.2, name: "closing", draw: (c, u, t) => { room(c, { drift: 0.12 + u * 0.02, ang: 0.5 }); setProduct(c, { scale: lerp(0.96, 1.0, u) }); textCol(c, { a: 1, ctaA: ease.out(clamp(u / 0.3)), ctaLine: ease.inOut(clamp((u - 0.25) / 0.5)) }); overlayGrain(c, tile, W, H, 0.045); } },
  ];
  const paper = (c, k) => { const s = W * 0.06, L = k < 0.5 ? -s : lerp(-s, W + s, (k - 0.5) * 2), Rr = k < 0.5 ? lerp(-s, W + s, k * 2) : W + s; const g = c.createLinearGradient(Rr - s, 0, Rr + s * 0.4, 0); c.fillStyle = "#f3ecdf"; c.fillRect(L, 0, Rr - L, H); if (k < 0.5 || k > 0.5) { c.save(); const sg = c.createLinearGradient(Rr, 0, Rr + W * 0.06, 0); sg.addColorStop(0, "rgba(40,25,10,0.28)"); sg.addColorStop(1, "rgba(40,25,10,0)"); c.fillStyle = sg; if (Rr < W) c.fillRect(Rr, 0, W * 0.06, H); c.restore(); } };
  return { id: "magazine", poster, scenes, trans: [paper, paper, paper], transDur: 0.8, bpm: 84, mood: "warm", music: { bpm: 84, drums: false, chords: [[261.63, 329.63, 392], [220, 277.18, 329.63], [246.94, 311.13, 369.99], [196, 246.94, 293.66]] } };
}

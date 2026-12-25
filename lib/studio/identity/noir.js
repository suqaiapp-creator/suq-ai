import { clamp, lerp, ease, rng, blurred, tint, productRect, drawProduct, sheen, grainTile, overlayGrain, vignette, fitText, drawLines, kindOf, hsl } from "./core.js";

/* الاستوديو الأسود: ظلام + مخروط ضوء + أرضية عاكسة + حافة ضوئية + ذهبي. حركة بطيئة وفخمة. */
export const NOIR_FONTS = { ar: '"ZahlaAmiri","ZahlaArabicBold",serif', en: '"ZahlaCinzel","ZahlaEnglishBold",serif', ui: '"ZahlaTajawalMd","ZahlaArabicBold",sans-serif' };

function fitH(P, maxW, maxH) { const bw = (P.bb.x1 - P.bb.x0) * P.w, bh = (P.bb.y1 - P.bb.y0) * P.h; return Math.min(maxH, maxW * bh / bw); }

function reflection(mk, P) { // انعكاس أرضية: النصف السفلي من المنتج مقلوباً مع تلاشٍ
  const bh = (P.bb.y1 - P.bb.y0) * P.h, rh = Math.ceil(bh * 0.62), y1 = P.bb.y1 * P.h, c = mk(P.w, rh), x = c.getContext("2d");
  x.save(); x.translate(0, y1 * 0 + 0); x.scale(1, -1); x.drawImage(P.img, 0, -y1 + 0, P.w, P.h); x.restore(); // الصورة مقلوبة حول خط القاعدة
  x.globalCompositeOperation = "destination-in"; const g = x.createLinearGradient(0, 0, 0, rh); g.addColorStop(0, "rgba(0,0,0,0.55)"); g.addColorStop(0.55, "rgba(0,0,0,0.12)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, P.w, rh);
  return blurred(mk, c, 1.4);
}

export function buildNoir(mk, P, o) {
  const { W, H, lang = "ar", title, cta, detailLabel } = o, kind = kindOf(W, H), ar = lang === "ar";
  const glowHue = o.neutral ? 38 : o.hue, glow = (a) => hsl(glowHue, o.neutral ? 0.55 : 0.8, o.neutral ? 0.55 : 0.5, a);
  const tile = grainTile(mk, 11), refl = reflection(mk, P), cone = { c: null };
  const titleFont = `${ar ? "" : ""}{s}px ${ar ? NOIR_FONTS.ar : NOIR_FONTS.en}`, uiFont = `{s}px ${NOIR_FONTS.ui}`;
  const bold = (s) => `700 ${s}px ${ar ? NOIR_FONTS.ar : NOIR_FONTS.en}`;
  // تخطيط حسب المقاس
  const Lx = {
    tall: { cx: 0.5, floor: 0.73, maxH: 0.54, maxW: 0.84, tY: 0.12, cY: 0.9 },
    port: { cx: 0.5, floor: 0.75, maxH: 0.55, maxW: 0.8, tY: 0.13, cY: 0.92 },
    sq: { cx: 0.5, floor: 0.76, maxH: 0.58, maxW: 0.8, tY: 0.155, cY: 0.92 },
    land: { cx: 0.33, floor: 0.77, maxH: 0.64, maxW: 0.42, tY: 0.4, cY: 0.64, tx: 0.72 },
  }[kind];
  const fy = H * Lx.floor;

  function coneLayer() { // مخروط الضوء مُمَوَّه مرة واحدة
    if (cone.c) return cone.c; const c = mk(W, H), x = c.getContext("2d"), cx = W * Lx.cx;
    const g = x.createLinearGradient(0, 0, 0, fy); g.addColorStop(0, "rgba(255,244,220,0.5)"); g.addColorStop(1, "rgba(255,244,220,0.0)");
    x.filter = `blur(${W * 0.03}px)`; x.fillStyle = g; x.beginPath(); x.moveTo(cx - W * 0.035, -H * 0.05); x.lineTo(cx + W * 0.035, -H * 0.05); x.lineTo(cx + W * 0.36, fy + H * 0.03); x.lineTo(cx - W * 0.36, fy + H * 0.03); x.closePath(); x.fill(); x.filter = "none"; cone.c = c; return c;
  }
  function set(c, { light = 1, scale = 1, dx = 0, dy = 0, reveal = 1, sweep = -1, time = 0, textA = 1, ctaA = 1, ctaPulse = 0, titleSize = 1, ts = null }) {
    const cx = W * Lx.cx + dx;
    // جدار خلفي
    c.fillStyle = "#07070a"; c.fillRect(0, 0, W, H);
    const wall = c.createRadialGradient(cx, fy * 0.55, 0, cx, fy * 0.55, W * 0.95); wall.addColorStop(0, glow(0.30 * light)); wall.addColorStop(0.5, glow(0.07 * light)); wall.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = wall; c.fillRect(0, 0, W, fy);
    // أرضية
    const fg = c.createLinearGradient(0, fy, 0, H); fg.addColorStop(0, "#1a1a20"); fg.addColorStop(0.3, "#0d0d11"); fg.addColorStop(1, "#040406"); c.fillStyle = fg; c.fillRect(0, fy, W, H - fy);
    const pool = c.createRadialGradient(cx, fy + H * 0.02, 0, cx, fy + H * 0.02, W * 0.55); pool.addColorStop(0, glow(0.34 * light)); pool.addColorStop(1, "rgba(0,0,0,0)"); c.save(); c.translate(0, fy); c.scale(1, 0.33); c.translate(0, -(fy + H * 0.02)); c.translate(0, fy + H * 0.02); c.fillStyle = pool; c.fillRect(0, -H, W, H * 4); c.restore();
    const hl = c.createLinearGradient(0, 0, W, 0); hl.addColorStop(0, "rgba(255,255,255,0)"); hl.addColorStop(0.5, `rgba(255,236,200,${0.28 * light})`); hl.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = hl; c.fillRect(0, fy - 1, W, 2);
    c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = 0.9 * light; c.drawImage(coneLayer(), dx * 0.5, 0); c.restore();
    // منتج
    const maxH = H * Lx.maxH, h = fitH(P, W * Lx.maxW, maxH) * scale, R = productRect(P, { cx, baseY: fy + dy, h });
    // ظل تلامس + انعكاس
    const bw = R.w * P.base.w * 0.75, bcx = R.x + R.w * P.base.cx, sh = c.createRadialGradient(bcx, R.baseY, 0, bcx, R.baseY, bw); sh.addColorStop(0, "rgba(0,0,0,0.85)"); sh.addColorStop(1, "rgba(0,0,0,0)");
    c.save(); c.translate(0, R.baseY); c.scale(1, 0.16); c.translate(0, -R.baseY); c.fillStyle = sh; c.fillRect(bcx - bw, R.baseY - bw, bw * 2, bw * 2); c.restore();
    const sc = R.h / P.h, rhh = refl.height - refl.pad * 2; c.save(); c.globalAlpha = 0.85 * clamp(reveal * 1.2 * light); c.drawImage(refl, R.x - refl.pad * sc, R.baseY - refl.pad * sc, refl.width * sc, refl.height * sc); c.restore();
    // المنتج بإضاءة: يبدأ معتماً ثم يُكشف
    drawProduct(c, P, R);
    const darkA = 1 - clamp(reveal); if (darkA > 0.01) { c.save(); c.globalAlpha = darkA * 0.96; c.drawImage(P.sil, R.x, R.y, R.w, R.h); c.restore(); }
    sheen(mk, c, P, R, 0.84 + Math.sin(time * 0.6) * 0.0, { color: "255,226,170", width: 0.05, strength: 0.28 * light, angle: 0.15 }); // حافة ضوئية يمين
    if (sweep >= 0) sheen(mk, c, P, R, sweep, { color: "255,244,220", width: 0.16, strength: 0.7, angle: 0.4 });
    // غبار
    const r = rng(5); c.save(); c.globalCompositeOperation = "lighter"; for (let i = 0; i < 38; i++) { const px = r() * W, py = r() * fy, sp = 6 + r() * 10, a = (0.1 + r() * 0.35) * light * (0.5 + 0.5 * Math.sin(time * 1.3 + i)); c.fillStyle = `rgba(255,235,200,${a})`; const rr = 0.8 + r() * 1.8; c.beginPath(); c.arc((px + time * sp * 3) % W, (py - time * sp + H * 4) % fy, rr, 0, TAUc); c.fill(); } c.restore();
    vignette(c, W, H, 0.6, 0.4); overlayGrain(c, tile, W, H, 0.05);
    // نص
    if (textA > 0.01 && title) titleBlock(c, textA, titleSize, ts);
    if (ctaA > 0.01 && cta) ctaPill(c, ctaA, ctaPulse);
    return R;
  }
  const TAUc = Math.PI * 2;
  function goldFill(c, y0, y1) { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, "#fff0bf"); g.addColorStop(0.45, "#dcb766"); g.addColorStop(1, "#9c7430"); return g; }
  function titleBlock(c, a, k = 1, ts = null) {
    const tx = kind === "land" ? W * Lx.tx : W / 2, mw = kind === "land" ? W * 0.4 : W * 0.84, ty = ts?.y ?? H * Lx.tY;
    const f = fitText(c, title, `700 {s}px ${ar ? NOIR_FONTS.ar : NOIR_FONTS.en}`, mw, (kind === "land" ? H * 0.13 : W * 0.135) * k, W * 0.05, 2);
    c.save(); c.globalAlpha = clamp(a); c.font = `700 ${f.size}px ${ar ? NOIR_FONTS.ar : NOIR_FONTS.en}`; c.shadowColor = "rgba(230,190,110,0.55)"; c.shadowBlur = f.size * 0.4; c.fillStyle = goldFill(c, ty - f.size, ty + f.size * 0.3);
    const rise = (1 - clamp(a)) * f.size * 0.4; const hh = drawLines(c, f.lines, tx, ty + rise, f.size, 1.12); c.shadowBlur = 0;
    const ly = ty + rise + hh - f.size * 0.55 + f.size * 0.25; const lw = Math.min(mw * 0.5, f.size * 5);
    c.strokeStyle = "rgba(220,180,100,0.8)"; c.lineWidth = Math.max(1.5, W * 0.0018);
    c.beginPath(); c.moveTo(tx - lw, ly); c.lineTo(tx - f.size * 0.18, ly); c.moveTo(tx + f.size * 0.18, ly); c.lineTo(tx + lw, ly); c.stroke();
    c.fillStyle = "#e3c57d"; c.save(); c.translate(tx, ly); c.rotate(Math.PI / 4); c.fillRect(-f.size * 0.07, -f.size * 0.07, f.size * 0.14, f.size * 0.14); c.restore(); c.restore();
  }
  function ctaPill(c, a, pulse = 0) {
    const s = Math.round(W * (kind === "land" ? 0.026 : 0.04)), cx = kind === "land" ? W * Lx.tx : W / 2, cy = H * Lx.cY; c.font = `700 ${s}px ${NOIR_FONTS.ui}`;
    const tw = c.measureText(cta).width, pw = tw + s * 2.6, ph = s * 2.1, k = 1 + pulse * 0.04; c.save(); c.globalAlpha = clamp(a); c.translate(cx, cy); c.scale(k, k);
    c.shadowColor = `rgba(230,190,110,${0.25 + pulse * 0.35})`; c.shadowBlur = s * 0.9; c.fillStyle = "rgba(14,12,9,0.78)"; rr(c, -pw / 2, -ph / 2, pw, ph, ph / 2); c.fill(); c.shadowBlur = 0;
    c.strokeStyle = "#dcb766"; c.lineWidth = Math.max(2, W * 0.0022); rr(c, -pw / 2, -ph / 2, pw, ph, ph / 2); c.stroke(); c.fillStyle = "#f0d28a"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(cta, 0, s * 0.06); c.restore();
  }
  const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };

  // مشهد التفصيل: لقطة قريبة بإطار ذهبي وانعكاس
  function detailScene(c, u, time) {
    const D = o.detail; c.fillStyle = "#050507"; c.fillRect(0, 0, W, H);
    const wall = c.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.4, W); wall.addColorStop(0, glow(0.22)); wall.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = wall; c.fillRect(0, 0, W, H);
    const side = Math.min(W * 0.84, H * 0.5), x0 = (W - side) / 2, y0 = H * (kind === "land" ? 0.12 : 0.2), zoom = lerp(1.0, 1.14, ease.inOut(u));
    c.save(); rr(c, x0, y0, side, side, side * 0.02); c.clip(); const cw = D.w / zoom, chh = D.h / zoom; c.drawImage(P.img, D.x + (D.w - cw) / 2, D.y + (D.h - chh) / 2, cw, chh, x0, y0, side, side);
    const g = c.createLinearGradient(x0, 0, x0 + side, 0), p = lerp(-0.3, 1.3, ease.inOut(clamp(u * 1.15))); g.addColorStop(clamp(p - 0.18), "rgba(255,240,210,0)"); g.addColorStop(clamp(p), "rgba(255,240,210,0.38)"); g.addColorStop(clamp(p + 0.18), "rgba(255,240,210,0)"); c.globalCompositeOperation = "lighter"; c.fillStyle = g; c.fillRect(x0, y0, side, side); c.globalCompositeOperation = "source-over";
    const ev = c.createLinearGradient(0, y0, 0, y0 + side); ev.addColorStop(0, "rgba(0,0,0,0.25)"); ev.addColorStop(0.3, "rgba(0,0,0,0)"); ev.addColorStop(1, "rgba(0,0,0,0.35)"); c.fillStyle = ev; c.fillRect(x0, y0, side, side); c.restore();
    c.strokeStyle = "rgba(220,183,102,0.9)"; c.lineWidth = Math.max(2, W * 0.0025); rr(c, x0, y0, side, side, side * 0.02); c.stroke();
    c.strokeStyle = "rgba(220,183,102,0.35)"; rr(c, x0 - W * 0.014, y0 - W * 0.014, side + W * 0.028, side + W * 0.028, side * 0.03); c.stroke();
    // انعكاس الإطار
    c.save(); c.globalAlpha = 0.28; c.translate(0, y0 + side + (y0 + side)); c.scale(1, -1); c.beginPath(); c.rect(x0, y0 + side * 0.6, side, side * 0.4); c.restore();
    c.save(); const rf = mk(Math.round(side), Math.round(side * 0.34)), rx = rf.getContext("2d"); rx.translate(0, side * 0.34); rx.scale(1, -1); const cw2 = D.w / zoom, ch2 = D.h / zoom; rx.drawImage(P.img, D.x + (D.w - cw2) / 2, D.y + (D.h - ch2) / 2 + ch2 * 0.66, cw2, ch2 * 0.34, 0, 0, side, side * 0.34); rx.globalCompositeOperation = "destination-in"; const gg = rx.createLinearGradient(0, 0, 0, side * 0.34); gg.addColorStop(0, "rgba(0,0,0,0.5)"); gg.addColorStop(1, "rgba(0,0,0,0)"); rx.fillStyle = gg; rx.fillRect(0, 0, side, side * 0.34); c.drawImage(rf, x0, y0 + side + W * 0.008); c.restore();
    if (detailLabel) { const s = Math.round(W * 0.042); c.font = `700 ${s}px ${ar ? NOIR_FONTS.ar : NOIR_FONTS.en}`; c.fillStyle = goldFill(c, H * 0.82, H * 0.86); c.textAlign = "center"; c.textBaseline = "alphabetic"; c.globalAlpha = ease.out(u * 3); c.fillText(detailLabel, W / 2, y0 + side + H * (kind === "land" ? 0.2 : 0.13)); c.globalAlpha = 1; }
    vignette(c, W, H, 0.55, 0.45); overlayGrain(c, tile, W, H, 0.05);
  }

  const poster = (c) => set(c, { light: 1, scale: 1, reveal: 1, sweep: 0.46, time: 1.2, textA: 1, ctaA: 1 });
  // سيناريو الفيديو: 4 مشاهد مختلفة التكوين
  const scenes = [
    { dur: 3.6, name: "reveal", draw: (c, u, t) => { const rv = ease.inOut(clamp((u - 0.1) / 0.7)); set(c, { light: ease.out(clamp(u / 0.5)), scale: lerp(0.78, 0.9, ease.out(u)), dy: lerp(H * 0.01, 0, u), reveal: rv, time: t, textA: ease.out(clamp((u - 0.55) / 0.4)), ctaA: 0 }); } },
    { dur: 4.0, name: "hero", draw: (c, u, t) => { set(c, { light: 1, scale: lerp(0.98, 1.1, ease.inOut(u)), dx: Math.sin(u * Math.PI) * W * 0.025 - W * 0.012, reveal: 1, sweep: clamp((u - 0.12) / 0.6), time: t + 3, textA: 1, ctaA: 0, titleSize: 0.9 }); } },
    { dur: 4.0, name: "detail", draw: (c, u, t) => detailScene(c, u, t) },
    { dur: 3.4, name: "close", draw: (c, u, t) => { set(c, { light: 1, scale: lerp(0.84, 0.92, ease.out(u)), reveal: 1, sweep: u > 0.2 && u < 0.7 ? (u - 0.2) / 0.5 : -1, time: t + 9, textA: 1, ctaA: ease.out(clamp(u / 0.3)), ctaPulse: Math.sin(t * 5) * 0.5 + 0.5, titleSize: 1.08, ts: { y: H * (kind === "land" ? 0.36 : 0.15) } }); } },
  ];
  // انتقالات (تُرسم فوق الإطار): أبيض ضوئي ثم أسود؛ كلها تعتيم/وميض لا نسخ شبحية
  const trans = [
    (c, k) => { const a = Math.sin(clamp(k) * Math.PI); c.fillStyle = `rgba(255,236,200,${0.55 * a * a})`; c.fillRect(0, 0, W, H); c.fillStyle = `rgba(0,0,0,${0.55 * a})`; c.fillRect(0, 0, W, H); },
    (c, k) => { const a = Math.sin(clamp(k) * Math.PI); c.fillStyle = `rgba(0,0,0,${a * 0.98})`; c.fillRect(0, 0, W, H); },
    (c, k) => { const a = Math.sin(clamp(k) * Math.PI); c.fillStyle = `rgba(0,0,0,${a * 0.98})`; c.fillRect(0, 0, W, H); },
  ];
  return { id: "noir", poster, scenes, trans, transDur: 0.4, bpm: 72, mood: "warm", music: { bpm: 72, drums: false, chords: [[196, 233.08, 293.66], [174.61, 207.65, 261.63], [155.56, 196, 233.08], [164.81, 196, 246.94]] } };
}

import { clamp, lerp, prog, eOut, eOut5, eInOut, eBack, eElastic, rng, text, textW, fit, wrap, prepProduct, productRect, contactShadow, glow, grain, vignette, geom, hex, money, currencyOf, discountOf, beats, setF } from "./core.js";

const YEL = "#ffd23f", YEL_L = "#fff0a0", RED = "#e8341c", RED_D = "#8f1410", BROWN = "#4a1a0c", CREAM = "#fff6e0";

export function createFood(env) {
  const { W, H, lang, rtl, copy, product, makeCanvas, D, seed } = env, G = geom(W, H), u = G.u, ar = lang === "ar";
  const FT = ar ? "TplLalezar" : "TplArchivo", FB = ar ? "TplTajawal" : "TplMontserrat", WT = 400, WB = ar ? 800 : 800, B = beats(D);
  const hasS = !!copy.subtitle, rand = rng(seed + 11), L = layout();
  function layout() {
    const o = G.ori;
    if (o === "land") { const px = rtl ? 0.29 : 0.71, tx0 = rtl ? W * 0.53 : W * 0.05, tx1 = rtl ? W * 0.95 : W * 0.47; return { col: true, al: rtl ? "right" : "left", tx: rtl ? tx1 : tx0, tw: tx1 - tx0, prod: { cx: W * px, baseY: H * 0.80, maxW: W * 0.40, maxH: H * 0.64 }, title: { y: H * 0.20, size: (ar ? 130 : 100) * u }, sub: { y: H * 0.40 }, chips: { y: H * 0.53 }, price: { y: H * 0.73 }, cta: { y: H * 0.88, w: Math.min(W * 0.36, 620 * u) }, brand: { y: H * 0.965 }, board: H * 0.80, wallEnd: 0.80 }; }
    const k = { sq: { t: 0.125, s: 0.262, pc: 0.48, ph: 0.38, ph0: 0.44, pw: 0.76, pb: 0.69, ch: 0.815, pr: 0.665, c: 0.905, b: 0.965, we: 0.71 }, por: { t: 0.12, s: 0.245, pc: 0.5, ph: 0.37, ph0: 0.43, pw: 0.84, pb: 0.685, ch: 0.805, pr: 0.67, c: 0.895, b: 0.96, we: 0.71 }, tall: { t: 0.105, s: 0.225, pc: 0.5, ph: 0.36, ph0: 0.42, pw: 0.98, pb: 0.65, ch: 0.775, pr: 0.64, c: 0.865, b: 0.95, we: 0.69 } }[o];
    return { col: false, al: "center", tx: W / 2, tw: W * 0.9, prod: { cx: W / 2, baseY: H * k.pb, maxW: W * k.pw, maxH: H * (hasS ? k.ph : k.ph0) }, title: { y: H * k.t, size: (o === "tall" ? (ar ? 170 : 132) : (ar ? 150 : 116)) * u }, sub: { y: H * k.s }, chips: { y: H * k.ch }, price: { y: H * k.pr }, cta: { y: H * k.c, w: Math.min(W * 0.72, 700 * u) }, brand: { y: H * k.b }, board: H * k.pb, wallEnd: k.we };
  }
  const { dw, dh } = productRect(product, L.prod.maxW, L.prod.maxH), pl = prepProduct(makeCanvas, product, dw, dh, { keyLeft: true, rim: "#fff0c0", rimA: 0.28 });
  const cx = L.prod.cx, baseY = L.prod.baseY, midY = baseY - dh * 0.5, boardY = L.board;

  /* ---- الخلفية الثابتة: جدار ناري + طاولة خشب + لوح تقديم ---- */
  const bg = makeCanvas(W, H), b = bg.getContext("2d"), wallH = H * L.wallEnd;
  { const g = b.createRadialGradient(cx, midY, 0, cx, midY, Math.max(W, H) * 0.75); g.addColorStop(0, "#ffb42e"); g.addColorStop(0.35, "#ff7a14"); g.addColorStop(0.7, "#d92b1c"); g.addColorStop(1, "#6e0c12"); b.fillStyle = g; b.fillRect(0, 0, W, H);
    // نقاط هاف تون في الأطراف
    b.save(); b.fillStyle = "rgba(90,10,10,0.07)"; const st = 26 * u; for (let y = 0; y < wallH; y += st) for (let x = (Math.round(y / st) % 2) * st / 2; x < W; x += st) { const d = Math.hypot(x - cx, y - midY) / (Math.hypot(W, H) * 0.5), r = Math.max(0, d - 0.45) * 12 * u; if (r > 0.4) { b.beginPath(); b.arc(x, y, r, 0, 7); b.fill(); } } b.restore();
    // طاولة خشب بمنظور
    const ty = boardY - 6 * u, wg = b.createLinearGradient(0, ty, 0, H); wg.addColorStop(0, "#6b3a1d"); wg.addColorStop(0.4, "#4a2512"); wg.addColorStop(1, "#24100a"); b.fillStyle = wg; b.fillRect(0, ty, W, H - ty);
    b.save(); b.beginPath(); b.rect(0, ty, W, H - ty); b.clip();
    for (let i = -14; i <= 14; i++) { const xb = cx + i * W * 0.11, xt = cx + i * W * 0.045; b.strokeStyle = "rgba(20,8,4,0.55)"; b.lineWidth = 2.2 * u; b.beginPath(); b.moveTo(xt, ty); b.lineTo(xb + (xb - cx) * 0.9, H); b.stroke(); b.strokeStyle = "rgba(255,170,90,0.10)"; b.lineWidth = 1.2 * u; b.beginPath(); b.moveTo(xt + 3 * u, ty); b.lineTo(xb + (xb - cx) * 0.9 + 4 * u, H); b.stroke(); }
    for (let i = 0; i < 80; i++) { const y = ty + Math.pow(rand(), 1.6) * (H - ty), x = rand() * W, l = (60 + rand() * 220) * u; b.strokeStyle = `rgba(255,190,120,${0.04 + rand() * 0.05})`; b.lineWidth = (0.8 + rand() * 1.4) * u; b.beginPath(); b.moveTo(x, y); b.bezierCurveTo(x + l * 0.3, y - 2 * u, x + l * 0.7, y + 3 * u, x + l, y); b.stroke(); }
    b.restore();
    const hl = b.createLinearGradient(0, ty - 2, 0, ty + 14 * u); hl.addColorStop(0, "rgba(255,210,150,0.9)"); hl.addColorStop(1, "rgba(255,210,150,0)"); b.fillStyle = hl; b.fillRect(0, ty - 2, W, 14 * u);
    // لوح تقديم دائري (خشب فاتح) تحت المنتج
    const rx = Math.max(dw * 0.62, W * 0.26), ry = rx * 0.16, by = boardY - ry * 0.1;
    b.save(); b.translate(cx, by + 10 * u); b.scale(1, 0.16); b.fillStyle = "rgba(0,0,0,0.5)"; b.beginPath(); b.arc(0, 0, rx * 1.06, 0, 7); b.fill(); b.restore();
    b.fillStyle = "#7a4a22"; b.beginPath(); b.ellipse(cx, by + 12 * u, rx, ry, 0, 0, 7); b.fill();
    const bg2 = b.createRadialGradient(cx - rx * 0.3, by - ry * 0.5, 0, cx, by, rx); bg2.addColorStop(0, "#f0b774"); bg2.addColorStop(0.7, "#c98a4b"); bg2.addColorStop(1, "#9c6532"); b.fillStyle = bg2; b.beginPath(); b.ellipse(cx, by, rx, ry, 0, 0, 7); b.fill();
    b.save(); b.beginPath(); b.ellipse(cx, by, rx, ry, 0, 0, 7); b.clip(); b.strokeStyle = "rgba(110,60,20,0.22)"; b.lineWidth = 1.4 * u; for (let k = 0.2; k < 1; k += 0.12) { b.beginPath(); b.ellipse(cx, by, rx * k, ry * k, 0, 0, 7); b.stroke(); } b.restore();
    b.strokeStyle = "rgba(255,225,170,0.8)"; b.lineWidth = 2.4 * u; b.beginPath(); b.ellipse(cx, by, rx, ry, 0, Math.PI * 1.05, Math.PI * 1.95); b.stroke();
  }
  const grn = grain(makeCanvas, W, H, seed, 0.04);
  // جسيمات: بذور/توابل تنفجر عند ظهور المنتج ثم تتساقط، وجمرات تصعد
  const bits = Array.from({ length: 14 }, (_, i) => { const a = -Math.PI / 2 + (rand() - 0.5) * 2.6, v = (380 + rand() * 520) * u; return { vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: (5 + rand() * 9) * u, rot: rand() * 6, vr: (rand() - 0.5) * 9, col: ["#fff1c4", "#ffe08a", "#ff7a3a", "#7ac35a", "#ffffff"][i % 5] }; });
  const embers = Array.from({ length: 10 }, () => ({ x: rand() * W, y: rand() * H, s: (40 + rand() * 90) * u, r: (1.5 + rand() * 3.5) * u, ph: rand() * 6.28 }));
  const steam = Array.from({ length: 7 }, (_, i) => ({ x: cx + (rand() - 0.5) * dw * 0.6, ph: i * 1.7 + rand() * 3, w: (60 + rand() * 80) * u }));

  const feats = (copy.features || []).filter(Boolean).slice(0, 3), cta = copy.cta || (ar ? "اطلب الآن" : "ORDER NOW"), disc = discountOf(copy), cur = currencyOf(lang, copy);

  const star = (c, r, n = 16, k = 0.86) => { c.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * k : r; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath(); };
  const extrude = (c, s, x, y, size, fill, ext, depth, rot = 0, al = "center", ls = 0) => { c.save(); c.translate(x, y); c.rotate(rot); for (let d = depth; d >= 1; d--) text(c, s, 0, d * 1.15 * u, { font: FT, size, weight: WT, color: ext, align: al, rtl, ls, stroke: ext, strokeW: 14 * u }); text(c, s, 0, 0, { font: FT, size, weight: WT, color: fill, align: al, rtl, ls, stroke: BROWN, strokeW: 7 * u }); text(c, s, 0, 0, { font: FT, size, weight: WT, color: fill, align: al, rtl, ls }); c.restore(); };

  function frame(c, t) {
    c.save(); c.clearRect(0, 0, W, H);
    const beat = (t * 112) / 60, bp = Math.exp(-(beat % 1) * 5) * (t > 1.2 ? 1 : 0);
    const cam = 1.22 - 0.22 * eOut5(prog(t, 0, 1.4 * D / 15)) + 0.012 * bp + 0.04 * eInOut(prog(t, 2 * D / 15, 8 * D / 15)) - 0.03 * eInOut(prog(t, 8 * D / 15, 10 * D / 15));
    c.translate(W / 2, H * 0.5); c.scale(cam, cam); c.translate(-W / 2, -H * 0.5);
    c.drawImage(bg, 0, 0);
    // أشعة دوّارة خلف المنتج (فوق الجدار فقط)
    c.save(); c.beginPath(); c.rect(0, 0, W, boardY); c.clip(); c.translate(cx, midY); c.rotate(t * 0.12); c.fillStyle = "rgba(255,226,120,0.07)"; const R = Math.hypot(W, H);
    for (let i = 0; i < 16; i++) { const a0 = (i / 16) * Math.PI * 2, a1 = a0 + Math.PI / 16; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a0) * R, Math.sin(a0) * R); c.lineTo(Math.cos(a1) * R, Math.sin(a1) * R); c.closePath(); c.fill(); } c.restore();
    // قرص الطبق الأصفر خلف المنتج
    { const pp = eBack(prog(t, B.prod[0] - 0.1, B.prod[1]), 1.4), r = Math.min(W, H) * (G.ori === "land" ? 0.25 : 0.29) * pp; if (r > 1) { c.save(); c.translate(cx, midY); const g = c.createRadialGradient(0, -r * 0.2, r * 0.1, 0, 0, r); g.addColorStop(0, "#ffe27a"); g.addColorStop(1, "#ffb81f"); c.fillStyle = g; c.shadowColor = "rgba(90,10,0,0.45)"; c.shadowBlur = 40 * u; c.shadowOffsetY = 14 * u; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.shadowColor = "transparent"; c.strokeStyle = "rgba(255,255,255,0.85)"; c.lineWidth = 5 * u; c.setLineDash([22 * u, 16 * u]); c.lineDashOffset = -t * 30; c.beginPath(); c.arc(0, 0, r * 0.93, 0, 7); c.stroke(); c.setLineDash([]); c.restore(); } }
    // بخار
    c.save(); c.globalCompositeOperation = "screen"; for (const s of steam) { const k2 = ((t * 0.22 + s.ph) % 2.2) / 2.2, y = midY - dh * 0.4 - k2 * dh * 0.9, a = Math.sin(k2 * Math.PI) * 0.16 * prog(t, 1.4, 2.4); const rr = s.w * (0.8 + k2 * 1.6); const g = c.createRadialGradient(s.x + Math.sin(t + s.ph) * 20 * u, y, 0, s.x + Math.sin(t + s.ph) * 20 * u, y, rr); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.beginPath(); c.arc(s.x + Math.sin(t + s.ph) * 20 * u, y, rr, 0, 7); c.fill(); } c.restore();
    // المنتج: ظهور مرتد + طفو خفيف
    const pp = eBack(prog(t, B.prod[0], B.prod[1] - 0.2), 2.0), bob = Math.sin(t * 2.2) * 6 * u * prog(t, 1.8, 2.6), rot = Math.sin(t * 1.3) * 0.016 * prog(t, 1.8, 2.6);
    contactShadow(c, cx, baseY + 6 * u, dw * 1.0, { alpha: 0.6 * clamp(pp), lift: -bob, color: "40,10,0", squash: 0.15 });
    c.save(); c.translate(cx, baseY + bob + (1 - clamp(pp, 0, 1.2)) * 120 * u); c.rotate(rot + (1 - clamp(pp)) * -0.25); const sc = Math.max(0.01, pp); c.scale(sc, sc); c.globalAlpha = clamp(pp * 2); c.drawImage(pl.lit, -dw / 2, -dh, dw, dh); c.restore();
    // انفجار البذور
    { const tt = t - (B.prod[0] + 0.5); if (tt > 0 && tt < 3.2) for (const p of bits) { const x = cx + p.vx * tt, y = midY + p.vy * tt + 0.5 * 1500 * u * tt * tt; if (y > H + 40 || x < -40 || x > W + 40) continue; c.save(); c.translate(x, y); c.rotate(p.rot + p.vr * tt); c.globalAlpha = clamp(1 - tt / 3.2 + 0.1); c.fillStyle = p.col; c.beginPath(); c.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, 7); c.fill(); c.restore(); } }
    // جمرات
    c.save(); c.globalCompositeOperation = "lighter"; for (const e of embers) { const y = ((e.y - e.s * t) % (H * 1.1) + H * 1.1) % (H * 1.1) - H * 0.05, x = e.x + Math.sin(t * 1.4 + e.ph) * 18 * u, a = 0.35 + 0.4 * Math.sin(t * 5 + e.ph); const g = c.createRadialGradient(x, y, 0, x, y, e.r * 3); g.addColorStop(0, `rgba(255,190,80,${a})`); g.addColorStop(1, "rgba(255,120,30,0)"); c.fillStyle = g; c.beginPath(); c.arc(x, y, e.r * 3, 0, 7); c.fill(); } c.restore();
    c.restore();
    c.save(); vignette(c, W, H, 0.38, 0.55); c.globalAlpha = 0.35; c.globalCompositeOperation = "overlay"; c.fillStyle = c.createPattern(grn, "repeat"); c.fillRect(0, 0, W, H); c.restore();
    ui(c, t, bp);
    const fade = 1 - prog(t, 0, 0.25); if (fade > 0) { c.fillStyle = `rgba(255,214,90,${fade})`; c.fillRect(0, 0, W, H); }
    const fo = prog(t, D - 0.4, D); if (fo > 0) { c.fillStyle = `rgba(30,6,2,${fo})`; c.fillRect(0, 0, W, H); }
  }

  function ui(c, t, bp) {
    const al = L.al, tx = L.tx, tw = L.tw;
    // العنوان: كتلة مجسمة تصفع الشاشة سطراً سطراً
    let tl = 1, ts = L.title.size;
    { const str = ar ? copy.title : String(copy.title).toUpperCase(); const lines = wrap(c, str, FT, ts, WT, tw, 2); ts = Math.min(ts, ...lines.map((s) => fit(c, s, FT, ts, WT, tw))); tl = lines.length; const lh = ts * 1.02, y0 = L.title.y - ((lines.length - 1) * lh) / 2;
      lines.forEach((s, i) => { const p = prog(t, B.title[0] + i * 0.18, B.title[0] + 0.55 + i * 0.18), e = eBack(p, 2.4); if (p <= 0) return; const rot = (rtl ? 1 : -1) * 0.035; c.save(); c.globalAlpha = clamp(p * 3); extrude(c, s, tx + (L.col ? 0 : 0), y0 + i * lh, ts * (0.6 + 0.4 * e), i % 2 ? "#ffffff" : YEL, RED_D, Math.round(9 * u), rot, al, ar ? 0 : 1 * u); c.restore(); }); }
    const offY = (tl - 1) * ts * 0.5;
    // شريط العنوان الفرعي
    { const p = eOut(prog(t, B.sub[0], B.sub[1])); if (copy.subtitle && p > 0) { const sz = (ar ? 40 : 30) * u, s = ar ? copy.subtitle : copy.subtitle.toUpperCase(), w = Math.min(tw * 0.9, textW(c, s, FB, sz, WB, ar ? 0 : 2 * u) + 90 * u), h = sz * 1.9, y = L.sub.y + offY; c.save(); c.translate(L.col ? (al === "left" ? tx + w / 2 : tx - w / 2) : W / 2, y); c.rotate(-0.025 * (rtl ? -1 : 1)); c.scale(p, 1); c.globalAlpha = p; c.fillStyle = RED_D; c.beginPath(); c.moveTo(-w / 2 - 26 * u, -h / 2 + 6 * u); c.lineTo(-w / 2 + 14 * u, -h / 2 + 6 * u); c.lineTo(-w / 2 + 14 * u, h / 2 + 6 * u); c.lineTo(-w / 2 - 26 * u, h / 2 + 6 * u); c.lineTo(-w / 2 - 10 * u, 6 * u); c.closePath(); c.fill(); c.beginPath(); c.moveTo(w / 2 + 26 * u, -h / 2 + 6 * u); c.lineTo(w / 2 - 14 * u, -h / 2 + 6 * u); c.lineTo(w / 2 - 14 * u, h / 2 + 6 * u); c.lineTo(w / 2 + 26 * u, h / 2 + 6 * u); c.lineTo(w / 2 + 10 * u, 6 * u); c.closePath(); c.fill(); const g = c.createLinearGradient(0, -h / 2, 0, h / 2); g.addColorStop(0, "#ff4a2a"); g.addColorStop(1, "#c8200f"); c.fillStyle = g; c.fillRect(-w / 2, -h / 2, w, h); c.fillStyle = "rgba(255,255,255,0.25)"; c.fillRect(-w / 2, -h / 2, w, 3 * u); text(c, s, 0, 2 * u, { font: FB, size: sz, weight: WB, color: "#fff", align: "center", rtl, ls: ar ? 0 : 2 * u, maxW: w - 30 * u }); c.restore(); } }
    // شرائح المزايا (ملصقات)
    if (feats.length) { const sz = (ar ? 32 : 23) * u, padX = 28 * u, h = sz * 1.9, gap = 16 * u; const ws = feats.map((s) => textW(c, ar ? s : s.toUpperCase(), FB, sz, WB) + padX * 2 + 28 * u);
      let rows = [feats.map((_, i) => i)]; const tot = ws.reduce((a, v) => a + v, 0) + gap * (feats.length - 1); if (L.col || tot > W * 0.94) rows = L.col ? feats.map((_, i) => [i]) : [[...feats.keys()].slice(0, 2), [...feats.keys()].slice(2)].filter((r) => r.length);
      rows.forEach((row, ri) => { const rw = row.reduce((a, i) => a + ws[i], 0) + gap * (row.length - 1); let cur = L.col ? (al === "left" ? tx : tx - rw) : W / 2 - rw / 2; const yy = L.chips.y + ri * (L.col ? h * 1.25 : h * 1.2);
        const order = rtl && !L.col ? [...row].reverse() : row; order.forEach((i) => { const w = ws[i], p = eBack(prog(t, B.feat[i], B.feat[i] + 0.55), 2.2); if (p > 0) { c.save(); c.translate(cur + w / 2, yy); c.scale(Math.max(0.01, p), Math.max(0.01, p)); c.shadowColor = "rgba(0,0,0,0.4)"; c.shadowBlur = 14 * u; c.shadowOffsetY = 6 * u; c.fillStyle = "rgba(48,10,4,0.62)"; c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, h / 2); c.fill(); c.shadowColor = "transparent"; c.strokeStyle = "rgba(255,230,170,0.55)"; c.lineWidth = 1.6 * u; c.stroke(); c.fillStyle = YEL; c.beginPath(); c.arc(rtl ? w / 2 - padX * 0.7 : -w / 2 + padX * 0.7, 0, 6 * u, 0, 7); c.fill(); text(c, ar ? feats[i] : feats[i].toUpperCase(), (rtl ? -14 : 14) * u, 2 * u, { font: FB, size: sz, weight: WB, color: CREAM, align: "center", rtl }); c.restore(); } cur += w + gap; }); }); }
    // شارة السعر: نجمة صفراء
    const pr = prog(t, B.price[0], B.price[1]);
    if (pr > 0 && copy.price) { const e = eBack(pr, 2.0), R = Math.min(W, H) * (G.ori === "land" ? 0.125 : 0.102), bx = L.col ? cx + (rtl ? 1 : -1) * (dw * 0.55) : cx + (rtl ? 1 : -1) * Math.min(W * 0.33, dw * 0.55 + R * 0.4), by = L.col ? L.price.y : L.price.y;
      c.save(); c.translate(Math.min(W - R * 0.9, Math.max(R * 0.9, bx)), by); c.rotate((rtl ? 1 : -1) * 0.12 + Math.sin(t * 1.6) * 0.02); const s = Math.max(0.01, e) * (1 + 0.025 * bp); c.scale(s, s); c.shadowColor = "rgba(60,8,0,0.55)"; c.shadowBlur = 24 * u; c.shadowOffsetY = 10 * u;
      star(c, R, 18, 0.88); const g = c.createRadialGradient(0, -R * 0.3, R * 0.1, 0, 0, R); g.addColorStop(0, "#fff08a"); g.addColorStop(1, "#ffc41f"); c.fillStyle = g; c.fill(); c.shadowColor = "transparent"; c.lineWidth = 5 * u; c.strokeStyle = RED_D; c.stroke(); c.beginPath(); c.arc(0, 0, R * 0.8, 0, 7); c.strokeStyle = "rgba(143,20,16,0.35)"; c.lineWidth = 2.5 * u; c.stroke();
      const main = money(copy.price, lang), nsz = R * 0.68, wn = textW(c, main, FT, nsz, WT), csz = nsz * 0.38; const old = disc ? money(copy.oldPrice, lang) : "";
      if (old) { const osz = R * 0.27, ow = textW(c, old, FB, osz, 700); text(c, old, 0, -R * 0.56, { font: FB, size: osz, weight: 700, color: RED_D, align: "center", rtl, alpha: 0.9 }); c.strokeStyle = RED; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(-ow / 2 - 5 * u, -R * 0.56 + 3 * u); c.lineTo(ow / 2 + 5 * u, -R * 0.56 - 3 * u); c.stroke(); }
      text(c, main, 0, old ? R * 0.02 : -R * 0.04, { font: FT, size: Math.min(nsz, (R * 1.35 * 0.9 * nsz) / Math.max(wn, 1)), weight: WT, color: RED, align: "center", rtl, stroke: "#fff6d0", strokeW: 6 * u });
      text(c, cur, 0, R * 0.5, { font: FB, size: csz, weight: WB, color: RED_D, align: "center", rtl });
      c.restore(); }
    // شارة الخصم: دائرة حمراء مائلة على قمة المنتج
    const pd = prog(t, B.disc[0], B.disc[1]);
    if (pd > 0 && disc) { const e = eElastic(pd), r = Math.min(W, H) * (G.ori === "land" ? 0.082 : 0.072), bx = cx + (rtl ? -1 : 1) * Math.min(W * 0.34, dw * 0.5 + r * 0.2), by = baseY - dh * (G.ori === "land" ? 0.8 : 0.6); c.save(); c.translate(Math.min(W - r * 1.1, Math.max(r * 1.1, bx)), by); c.rotate((rtl ? -1 : 1) * 0.2); const s = Math.max(0.01, e); c.scale(s, s); c.shadowColor = "rgba(40,0,0,0.5)"; c.shadowBlur = 18 * u; c.shadowOffsetY = 8 * u; c.fillStyle = "#fff"; c.beginPath(); c.arc(0, 0, r * 1.08, 0, 7); c.fill(); c.shadowColor = "transparent"; const g = c.createLinearGradient(0, -r, 0, r); g.addColorStop(0, "#ff4a2a"); g.addColorStop(1, "#b81408"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
      const num = ar ? money(String(disc), "ar") + "٪" : disc + "%"; text(c, num, 0, -r * 0.1, { font: FT, size: r * 0.82, weight: WT, color: "#fff", align: "center", rtl: false }); text(c, ar ? "خصم" : "OFF", 0, r * 0.52, { font: FB, size: r * (ar ? 0.34 : 0.28), weight: WB, color: YEL_L, align: "center", rtl, ls: ar ? 0 : 3 * u }); c.restore(); }
    // زر الطلب
    const pc = prog(t, B.cta[0], B.cta[1]);
    if (pc > 0) { const e = eBack(pc, 1.8), w = L.cta.w, h = 92 * u, x = L.col ? (al === "left" ? tx + w / 2 : tx - w / 2) : W / 2, pulse = 1 + 0.03 * Math.sin(t * 5) * (t > B.cta[1] ? 1 : 0); c.save(); c.translate(x, L.cta.y); c.scale(Math.max(0.01, e) * pulse, Math.max(0.01, e) * pulse); c.shadowColor = "rgba(0,0,0,0.5)"; c.shadowBlur = 24 * u; c.shadowOffsetY = 10 * u;
      const g = c.createLinearGradient(0, -h / 2, 0, h / 2); g.addColorStop(0, "#ff5a33"); g.addColorStop(1, "#c4160a"); c.fillStyle = g; c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, h / 2); c.fill(); c.shadowColor = "transparent"; c.strokeStyle = "#fff6d8"; c.lineWidth = 5 * u; c.stroke();
      c.fillStyle = "rgba(255,255,255,0.22)"; c.beginPath(); c.roundRect(-w / 2 + 12 * u, -h / 2 + 8 * u, w - 24 * u, h * 0.35, h * 0.2); c.fill();
      text(c, ar ? cta : cta.toUpperCase(), (rtl ? 26 : -26) * u, 3 * u, { font: FT, size: (ar ? 54 : 38) * u, weight: WT, color: "#fff", align: "center", rtl, ls: ar ? 0 : 2 * u, maxW: w * 0.66 });
      c.fillStyle = YEL; const ax = (rtl ? -1 : 1) * (w / 2 - 54 * u); c.beginPath(); c.arc(ax, 0, 24 * u, 0, 7); c.fill(); c.fillStyle = RED_D; c.beginPath(); const d = rtl ? -1 : 1; c.moveTo(ax - 7 * u * d, -11 * u); c.lineTo(ax + 11 * u * d, 0); c.lineTo(ax - 7 * u * d, 11 * u); c.closePath(); c.fill(); c.restore(); }
    // العلامة
    const pb = eOut(prog(t, B.brand[0], B.brand[1])); if (pb > 0 && (copy.shopName || copy.contact)) { const s = [copy.shopName, copy.contact].filter(Boolean).join("   •   "); text(c, ar ? s : s.toUpperCase(), L.col ? tx : W / 2, L.brand.y, { font: FB, size: (ar ? 32 : 24) * u, weight: WB, color: "#ffe9c0", align: L.col ? al : "center", rtl, ls: ar ? 0 : 3 * u, alpha: pb, shadow: { color: "rgba(0,0,0,0.6)", blur: 8 * u, y: 2 * u } }); }
  }
  return { frame, W, H };
}

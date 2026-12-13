import { clamp, lerp, prog, eOut, eOut5, eInOut, eBack, rng, text, textW, fit, wrap, prepProduct, productRect, contactShadow, glow, grain, vignette, geom, hex, money, currencyOf, discountOf, beats } from "./core.js";

const CY = "#22d3ee", VI = "#7c5cff", MG = "#ff3dac", INK = "#e8f4ff", DIM = "#8fa7c4";

export function createTech(env) {
  const { W, H, lang, rtl, copy, product, makeCanvas, D, seed } = env, G = geom(W, H), u = G.u, ar = lang === "ar";
  const FT = ar ? "TplTajawal" : "TplMontserrat", WT = 800, FM = ar ? "TplTajawal" : "TplOrbitron", B = beats(D), rand = rng(seed + 23), S = rtl ? -1 : 1; // S: اتجاه بداية النص
  const L = layout();
  function layout() {
    const o = G.ori;
    if (o === "land") { const cxp = rtl ? W * 0.30 : W * 0.70, tx = rtl ? W * 0.94 : W * 0.06; return { col: true, al: rtl ? "right" : "left", tx, tw: W * 0.44, prod: { cx: cxp, baseY: H * 0.73, maxW: W * 0.34, maxH: H * 0.52 }, title: { y: H * 0.19, size: 78 * u }, sub: { y: H * 0.355 }, feat: { y: H * 0.47, step: H * 0.075 }, price: { y: H * 0.76 }, cta: { y: H * 0.90, w: W * 0.30 }, brand: { y: H * 0.07 } }; }
    const k = { sq: { t: 0.105, s: 0.215, f: 0.272, pb: 0.675, pw: 0.66, c: 0.915 }, por: { t: 0.1, s: 0.2, f: 0.255, pb: 0.67, pw: 0.7, c: 0.915 }, tall: { t: 0.09, s: 0.17, f: 0.215, pb: 0.645, pw: 0.84, c: 0.915 } }[o];
    const mc = makeCanvas(8, 8).getContext("2d"), fz = (ar ? 30 : 21) * u, ws = (copy.features || []).filter(Boolean).slice(0, 3).map((x) => textW(mc, ar ? x : x.toUpperCase(), FT, fz, ar ? 500 : 700, ar ? 0 : 1.5 * u) + 40 * u), one = ws.reduce((a, v) => a + v, 0) <= W * 0.86, rows = ws.length ? (one ? 1 : ws.length) : 0, fh = rows * 0.045 * H, top = ws.length ? k.f * H + fh + 0.022 * H : k.s * H + 0.07 * H;
    return { col: false, al: rtl ? "right" : "left", tx: rtl ? W * 0.93 : W * 0.07, tw: W * 0.86, prod: { cx: W * 0.5, baseY: H * k.pb, maxW: W * k.pw, maxH: Math.max(H * 0.3, H * k.pb - top) }, title: { y: H * k.t, size: (o === "tall" ? 72 : 76) * u }, sub: { y: H * k.s }, feat: { y: H * k.f, one }, price: { y: 0 }, cta: { y: H * 0.915, w: W * 0.84 }, brand: { y: H * 0.05 }, bar: 0.80 };
  }
  const { dw, dh } = productRect(product, L.prod.maxW, L.prod.maxH), pl = prepProduct(makeCanvas, product, dw, dh, { keyLeft: true, rim: "#9fe8ff", rimA: 0.4 });
  const cx = L.prod.cx, baseY = L.prod.baseY, cyp = baseY - dh * 0.5, hy = baseY - H * 0.02;

  const bg = makeCanvas(W, H), b = bg.getContext("2d");
  { const g = b.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#040614"); g.addColorStop(0.6, "#070c24"); g.addColorStop(1, "#02030a"); b.fillStyle = g; b.fillRect(0, 0, W, H);
    glow(b, cx, cyp, Math.max(W, H) * 0.55, VI, 0.26, "source-over"); glow(b, cx, cyp, Math.max(W, H) * 0.30, CY, 0.12, "lighter");
    const fg = b.createLinearGradient(0, hy, 0, H); fg.addColorStop(0, "rgba(10,18,50,0.95)"); fg.addColorStop(1, "rgba(2,3,10,1)"); b.fillStyle = fg; b.fillRect(0, hy, W, H - hy);
    for (let i = 0; i < 8; i++) { const x = rand() * W, y = rand() * hy, l = (60 + rand() * 220) * u; b.strokeStyle = `rgba(120,200,255,${0.03 + rand() * 0.05})`; b.lineWidth = 1 * u; b.beginPath(); b.moveTo(x, y); b.lineTo(x + l * 0.5, y - l); b.stroke(); }
  }
  const dots = Array.from({ length: 14 }, () => ({ x: rand() * W, y: rand() * H, s: (20 + rand() * 70) * u, r: (1 + rand() * 3) * u, ph: rand() * 6.28, c: [CY, VI, MG, "#ffffff"][Math.floor(rand() * 4)] }));
  const streaks = Array.from({ length: 0 }, (_, i) => ({ y: (0.1 + rand() * 0.8) * H, ph: i * 2.3 + rand() * 3, len: (240 + rand() * 360) * u, sp: 0.35 + rand() * 0.3 }));
  const grn = grain(makeCanvas, W, H, seed, 0.035);
  const feats = (copy.features || []).filter(Boolean).slice(0, 3), cta = copy.cta || (ar ? "اطلب الآن" : "ORDER NOW"), disc = discountOf(copy), cur = currencyOf(lang, copy);
  const grad = (c, x0, x1, a, b2) => { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, a); g.addColorStop(1, b2); return g; };
  const neon = (c, w, color) => { c.shadowColor = color; c.shadowBlur = 18 * u; c.lineWidth = w; };

  function frame(c, t) {
    c.save(); c.clearRect(0, 0, W, H);
    const cam = 1.1 - 0.1 * eOut5(prog(t, 0, 2.4 * D / 15)) + 0.04 * eInOut(prog(t, 2.4 * D / 15, 9 * D / 15)) - 0.02 * eInOut(prog(t, 9 * D / 15, 11 * D / 15)), px = Math.sin(t * 0.4) * 10 * u;
    c.translate(cx + px, H * 0.5); c.scale(cam, cam); c.translate(-cx, -H * 0.5);
    c.drawImage(bg, 0, 0);
    // أرضية شبكية بمنظور تتحرك نحو الكاميرا
    c.save(); c.beginPath(); c.rect(-W, hy, W * 3, H - hy + 200); c.clip(); const nV = 14;
    for (let i = -nV; i <= nV; i++) { const xb = cx + i * W * 0.16; const g = c.createLinearGradient(0, hy, 0, H); g.addColorStop(0, "rgba(34,211,238,0)"); g.addColorStop(1, "rgba(34,211,238,0.22)"); c.strokeStyle = g; c.lineWidth = 1.6 * u; c.beginPath(); c.moveTo(cx + i * W * 0.012, hy); c.lineTo(xb, H); c.stroke(); }
    const speed = 0.12; for (let i = 0; i < 8; i++) { const z = ((i / 8) + t * speed) % 1, f = z * z, y = hy + (H - hy + 40) * f; c.strokeStyle = `rgba(34,211,238,${0.05 + 0.22 * f})`; c.lineWidth = (1 + 2 * f) * u; c.beginPath(); c.moveTo(-W, y); c.lineTo(W * 2, y); c.stroke(); }
    c.restore();
    glow(c, cx, hy + 4 * u, W * 0.5, CY, 0.07, "lighter");
    // أنماط HUD دائرية خلف المنتج
    const R = Math.max(dw, dh) * 0.66, pp0 = eOut5(prog(t, 0.3, 1.8)); c.save(); c.translate(cx, cyp); c.globalCompositeOperation = "lighter";
    c.globalAlpha = pp0; neon(c, 1.6 * u, CY); c.shadowBlur = 6 * u; c.strokeStyle = hex(CY, 0.45); c.beginPath(); c.arc(0, 0, R, 0.2 + t * 0.5, 0.2 + t * 0.5 + 1.6); c.stroke(); c.restore();
    // منصة متوهجة
    const pl0 = eOut(prog(t, 0.2, 1.4)); { const rx = Math.max(dw * 0.62, W * 0.14); c.save(); c.translate(cx, baseY + 2 * u); c.scale(1, 0.2); c.globalCompositeOperation = "lighter"; c.globalAlpha = pl0; for (let i = 0; i < 2; i++) { const r = rx * (1 - i * 0.2) * (1 + 0.02 * Math.sin(t * 2 - i)); c.strokeStyle = hex(i === 1 ? VI : CY, 0.55 - i * 0.15); c.lineWidth = (5 - i) * u / 0.2 * 0.35; c.shadowColor = CY; c.shadowBlur = 8 * u; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); } const gg = c.createRadialGradient(0, 0, 0, 0, 0, rx); gg.addColorStop(0, "rgba(34,211,238,0.18)"); gg.addColorStop(1, "rgba(34,211,238,0)"); c.fillStyle = gg; c.beginPath(); c.arc(0, 0, rx, 0, 7); c.fill(); c.restore();
      // مخروط ضوء صاعد
      c.save(); c.globalCompositeOperation = "lighter"; const cg = c.createLinearGradient(0, baseY, 0, baseY - dh * 1.1); cg.addColorStop(0, `rgba(34,211,238,${0.07 * pl0})`); cg.addColorStop(1, "rgba(34,211,238,0)"); c.fillStyle = cg; c.beginPath(); c.moveTo(cx - rx * 0.9, baseY); c.lineTo(cx + rx * 0.9, baseY); c.lineTo(cx + rx * 0.5, baseY - dh * 1.1); c.lineTo(cx - rx * 0.5, baseY - dh * 1.1); c.closePath(); c.fill(); c.restore(); }
    // المنتج: يطفو، ظله وانعكاسه يتبعان الارتفاع
    const pp = eOut5(prog(t, B.prod[0], B.prod[1])), lift = (10 + Math.sin(t * 1.6) * 9) * u * pp, yy = baseY - lift - (1 - pp) * 90 * u;
    contactShadow(c, cx, baseY + 4 * u, dw * 0.95, { alpha: 0.55 * pp, lift: lift / u * 4, color: "0,10,30", squash: 0.13 });
    c.save(); c.globalAlpha = 0.34 * pp; c.drawImage(pl.refl, cx - dw / 2, baseY + lift + 2 * u, dw, pl.refl.height); c.restore();
    c.save(); c.globalAlpha = clamp(pp * 1.5); c.translate(cx, yy); const sc = 0.92 + 0.08 * pp; c.scale(sc, sc); c.drawImage(pl.lit, -dw / 2, -dh, dw, dh);
    // وميض مسح خفيف على حواف المنتج فقط (لا يبيّض الجسم)
    c.globalCompositeOperation = "source-atop"; const sw = ((t * 0.28) % 1.4) - 0.2, gx = -dw / 2 + dw * sw; const sg = c.createLinearGradient(gx - dw * 0.12, 0, gx + dw * 0.12, 0); sg.addColorStop(0, "rgba(160,235,255,0)"); sg.addColorStop(0.5, "rgba(160,235,255,0.14)"); sg.addColorStop(1, "rgba(160,235,255,0)"); c.fillStyle = sg; c.fillRect(-dw / 2, -dh, dw, dh); c.restore();
    // جسيمات + خطوط سرعة
    c.save(); c.globalCompositeOperation = "lighter";
    for (const d of dots) { const y = ((d.y - d.s * t) % (H * 1.1) + H * 1.1) % (H * 1.1) - H * 0.05, a = 0.12 + 0.28 * (0.5 + 0.5 * Math.sin(t * 2 + d.ph)); const g = c.createRadialGradient(d.x, y, 0, d.x, y, d.r * 3.5); g.addColorStop(0, hex(d.c, a)); g.addColorStop(1, hex(d.c, 0)); c.fillStyle = g; c.beginPath(); c.arc(d.x, y, d.r * 3.5, 0, 7); c.fill(); }
    for (const s of streaks) { const k = ((t * s.sp + s.ph) % 3) / 3; if (k > 0.35) continue; const x = -s.len + (W + s.len * 2) * (k / 0.35), g = c.createLinearGradient(x - s.len, 0, x, 0); g.addColorStop(0, "rgba(34,211,238,0)"); g.addColorStop(1, `rgba(150,230,255,${0.5 * Math.sin((k / 0.35) * Math.PI)})`); c.fillStyle = g; c.fillRect(x - s.len, s.y, s.len, 2 * u); }
    c.restore();
    c.restore();
    c.save(); vignette(c, W, H, 0.5, 0.45); c.globalAlpha = 0.4; c.globalCompositeOperation = "overlay"; c.fillStyle = c.createPattern(grn, "repeat"); c.fillRect(0, 0, W, H); c.restore();
    // خطوط مسح أفقية خفيفة
    
    ui(c, t);
    // مسح الكشف الافتتاحي: خط ضوء ينزل ويكشف المشهد
    { const k = prog(t, 0, 1.1); if (k < 1) { const y = H * eOut(k); c.fillStyle = "#02030a"; c.fillRect(0, y, W, H - y); c.save(); c.globalCompositeOperation = "lighter"; const g = c.createLinearGradient(0, y - 60 * u, 0, y + 4 * u); g.addColorStop(0, "rgba(34,211,238,0)"); g.addColorStop(1, "rgba(150,240,255,0.9)"); c.fillStyle = g; c.fillRect(0, y - 60 * u, W, 64 * u); c.restore(); } }
    const fo = prog(t, D - 0.5, D); if (fo > 0) { c.fillStyle = `rgba(2,3,10,${fo})`; c.fillRect(0, 0, W, H); }
  }

  function ui(c, t) {
    const al = L.al, tx = L.tx, tw = L.tw;
    // وسم العلامة أعلى الطرف المعاكس
    { const p = eOut(prog(t, 1.2, 2.0)); if (p > 0 && copy.shopName) { const s = ar ? copy.shopName : copy.shopName.toUpperCase(), sz = (ar ? 28 : 20) * u, w = textW(c, s, FM, sz, ar ? 500 : 700, ar ? 0 : 4 * u) + 44 * u, h = 52 * u, x = L.col ? (rtl ? W * 0.06 + w : W * 0.94 - w) : (rtl ? W * 0.07 + w : W * 0.93 - w), y = L.brand.y; c.save(); c.globalAlpha = p; c.strokeStyle = hex(CY, 0.8); c.lineWidth = 1.6 * u; c.beginPath(); c.roundRect(x, y - h / 2, w, h, 8 * u); c.stroke(); c.fillStyle = hex(CY, 0.08); c.fill(); text(c, s, x + w / 2, y + 1 * u, { font: FM, size: sz, weight: ar ? 500 : 700, color: CY, align: "center", rtl, ls: ar ? 0 : 4 * u }); c.restore(); } }
    // العنوان: كشف بمسح + شريط تمييز
    let tl = 1, ts = L.title.size;
    { const str = ar ? copy.title : String(copy.title).toUpperCase(); const lines = wrap(c, str, FT, ts, WT, tw * (L.col ? 1 : 0.9), 2); ts = Math.min(ts, ...lines.map((s) => fit(c, s, FT, ts, WT, tw * (L.col ? 1 : 0.9)))); tl = lines.length; const lh = ts * 1.08, y0 = L.title.y - ((lines.length - 1) * lh) / 2; const p = eOut(prog(t, B.title[0], B.title[1]));
      if (p > 0) { c.save(); c.beginPath(); const rw = tw * 1.05 * p; c.rect(rtl ? tx - rw : tx, 0, rw, H); c.clip();
        lines.forEach((s, i) => { const w = textW(c, s, FT, ts, WT), x0 = rtl ? tx - w : tx; const g = c.createLinearGradient(x0, 0, x0 + w, 0); g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#9fe8ff"); text(c, s, tx, y0 + i * lh, { font: FT, size: ts, weight: WT, align: al, rtl, grad: g, ls: ar ? 0 : 1 * u, shadow: { color: "rgba(34,211,238,0.30)", blur: 10 * u } }); }); c.restore();
        c.save(); c.globalAlpha = p; const ay = y0 - ts * 0.82, aw = 120 * u * p; c.fillStyle = grad(c, tx, tx + S * aw, CY, MG); c.fillRect(rtl ? tx - aw : tx, ay, aw, 6 * u); c.restore(); } }
    const offY = (tl - 1) * ts * 0.54;
    { const p = eOut(prog(t, B.sub[0], B.sub[1])); if (p > 0 && copy.subtitle) text(c, ar ? copy.subtitle : copy.subtitle.toUpperCase(), tx, L.sub.y + offY + (1 - p) * 12 * u, { font: FM, size: (ar ? 36 : 22) * u, weight: ar ? 500 : 500, color: CY, align: al, rtl, ls: ar ? 0 : 5 * u, alpha: p, maxW: tw }); }
    // المزايا: نص بسيط بلا خطوط توصيل (لا يتقاطع مع المنتج)
    const fsz = (ar ? 30 : 21) * u, FLs = ar ? 0 : 1.5 * u;
    if (feats.length) { const W2 = feats.map((x) => textW(c, ar ? x : x.toUpperCase(), FT, fsz, ar ? 500 : 700, FLs)); const one = !L.col && L.feat.one; let xr = tx;
      feats.forEach((x, i) => { const p = eOut(prog(t, B.feat[i], B.feat[i] + 0.7)), adv = S * (W2[i] + 48 * u); if (p > 0) { const y = L.col ? L.feat.y + i * L.feat.step + offY * 0.4 : (one ? L.feat.y : L.feat.y + i * 0.045 * H) + offY * 0.4, xx = one ? xr : tx;
        c.save(); c.globalAlpha = p; c.fillStyle = CY; c.beginPath(); c.arc(xx, y - fsz * 0.3, 4 * u, 0, 7); c.fill(); text(c, ar ? x : x.toUpperCase(), xx + S * 16 * u, y, { font: FT, size: fsz, weight: ar ? 500 : 700, color: INK, align: al, rtl, ls: FLs, shadow: { color: "rgba(0,0,0,0.7)", blur: 8 * u } }); c.restore(); } if (one) xr += adv; }); }
    // لوحة السعر الزجاجية
    const pr = eOut(prog(t, B.price[0], B.price[1]));
    if (pr > 0 && copy.price) {
      const colw = L.col ? tw : W * 0.86, ph = (L.col ? 0.13 : 0.145) * H, py = L.col ? L.price.y : H * L.bar + ph / 2 - 0.01 * H, w = L.col ? colw : (cta ? colw * 0.56 : colw), x0 = L.col ? (rtl ? tx - w : tx) : (rtl ? W * 0.93 - w : W * 0.07);
      c.save(); c.globalAlpha = pr; c.translate(0, (1 - pr) * 30 * u);
      c.beginPath(); c.roundRect(x0, py - ph / 2, w, ph, 18 * u); const gf = c.createLinearGradient(x0, py - ph / 2, x0 + w, py + ph / 2); gf.addColorStop(0, "rgba(124,92,255,0.22)"); gf.addColorStop(1, "rgba(34,211,238,0.10)"); c.fillStyle = gf; c.fill(); c.strokeStyle = grad(c, x0, x0 + w, hex(CY, 0.9), hex(VI, 0.9)); c.lineWidth = 2 * u; c.shadowColor = CY; c.shadowBlur = 5 * u; c.stroke(); c.shadowColor = "transparent";
      // أقواس الزوايا
      c.strokeStyle = CY; c.lineWidth = 3 * u; const k = 18 * u; for (const [x, y, sx2, sy2] of [[x0, py - ph / 2, 1, 1], [x0 + w, py - ph / 2, -1, 1], [x0, py + ph / 2, 1, -1], [x0 + w, py + ph / 2, -1, -1]]) { c.beginPath(); c.moveTo(x + sx2 * k, y); c.lineTo(x, y); c.lineTo(x, y + sy2 * k); c.stroke(); }
      const main = money(copy.price, lang), nsz = ph * 0.52, csz = nsz * 0.36, old = disc ? money(copy.oldPrice, lang) : ""; const wn = textW(c, main, FM, nsz, ar ? 800 : 800), wc = textW(c, cur, FT, csz, 700) + 12 * u, tot = wn + wc, cxm = x0 + w / 2 - (disc && !L.col ? 0 : 0);
      const xn = rtl ? cxm + tot / 2 - wn / 2 : cxm - tot / 2 + wn / 2, xc = rtl ? cxm - tot / 2 + wc / 2 : cxm + tot / 2 - wc / 2, ny = py + (old ? ph * 0.1 : 0);
      text(c, main, xn, ny, { font: FM, size: nsz, weight: 800, color: "#ffffff", align: "center", rtl, shadow: { color: "rgba(34,211,238,0.35)", blur: 10 * u } });
      text(c, cur, xc, ny + nsz * 0.14, { font: FT, size: csz, weight: 700, color: CY, align: "center", rtl });
      if (old) { const osz = ph * 0.2, ow = textW(c, old + " " + cur, FT, osz, 500), oy = py - ph * 0.32; text(c, old + " " + cur, cxm, oy, { font: FT, size: osz, weight: 500, color: DIM, align: "center", rtl }); c.strokeStyle = MG; c.lineWidth = 2.4 * u; c.beginPath(); c.moveTo(cxm - ow / 2 - 4 * u, oy + 2 * u); c.lineTo(cxm + ow / 2 + 4 * u, oy - 2 * u); c.stroke(); }
      c.restore();
      // كبسولة الخصم
      const pd = eBack(prog(t, B.disc[0], B.disc[1]), 2); if (pd > 0 && disc) { const dwid = 150 * u, dhh = 56 * u, dx = rtl ? x0 + 16 * u : x0 + w - dwid - 16 * u, dy = py - ph / 2 - dhh * 0.55; c.save(); c.translate(dx + dwid / 2, dy + dhh / 2); c.scale(Math.max(0.01, pd), Math.max(0.01, pd)); c.shadowColor = MG; c.shadowBlur = 10 * u; const g = c.createLinearGradient(-dwid / 2, 0, dwid / 2, 0); g.addColorStop(0, MG); g.addColorStop(1, VI); c.fillStyle = g; c.beginPath(); c.roundRect(-dwid / 2, -dhh / 2, dwid, dhh, dhh / 2); c.fill(); c.shadowColor = "transparent"; text(c, (ar ? money(String(disc), "ar") + "٪ خصم" : "-" + disc + "% OFF"), 0, 2 * u, { font: FM, size: (ar ? 28 : 22) * u, weight: 800, color: "#fff", align: "center", rtl, ls: ar ? 0 : 2 * u }); c.restore(); }
    }
    // زر الطلب النيون
    const pc = eOut(prog(t, B.cta[0], B.cta[1]));
    if (pc > 0) { let w, h = 84 * u, x, y; if (L.col) { w = L.cta.w; x = rtl ? tx - w : tx; y = L.cta.y; } else { w = W * 0.86 * 0.40; x = rtl ? W * 0.07 : W * 0.93 - w; y = H * L.bar + (0.145 * H) / 2 - 0.01 * H; }
      c.save(); c.globalAlpha = pc; c.translate(x + w / 2, y); const pulse = 1 + 0.02 * Math.sin(t * 4) * (t > B.cta[1] ? 1 : 0); c.scale(pulse, pulse); c.shadowColor = CY; c.shadowBlur = 10 * u; const g = c.createLinearGradient(-w / 2, 0, w / 2, 0); g.addColorStop(0, CY); g.addColorStop(1, VI); c.fillStyle = g; c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, 14 * u); c.fill(); c.shadowColor = "transparent"; c.fillStyle = "rgba(255,255,255,0.18)"; c.beginPath(); c.roundRect(-w / 2 + 6 * u, -h / 2 + 5 * u, w - 12 * u, h * 0.4, 10 * u); c.fill();
      text(c, ar ? cta : cta.toUpperCase(), 0, 2 * u, { font: FT, size: (ar ? 40 : 26) * u, weight: 800, color: "#03121c", align: "center", rtl, ls: ar ? 0 : 3 * u, maxW: w * 0.8 }); c.restore(); }
    // رقم الاتصال
    const pb = eOut(prog(t, B.brand[0], B.brand[1])); if (pb > 0 && copy.contact) text(c, copy.contact, L.col ? tx : W / 2, H * 0.972, { font: "TplOrbitron", size: 20 * u, weight: 600, color: DIM, align: L.col ? al : "center", ls: 4 * u, alpha: pb });
  }
  return { frame, W, H, dbg: { L, dw, dh, cx, baseY, cyp, hy } };
}

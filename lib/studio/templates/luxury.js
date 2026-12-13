import { clamp, lerp, prog, eOut, eOut5, eInOut, eBack, rng, text, textW, fit, wrap, prepProduct, productRect, contactShadow, glow, grain, vignette, geom, hex, money, currencyOf, discountOf, beats, setF } from "./core.js";

const GOLD = "#d9b45f", GOLD_L = "#f6e3a8", GOLD_D = "#8c6a2b", INK = "#0b0907";

export function createLuxury(env) {
  const { W, H, lang, rtl, copy, product, makeCanvas, D, seed } = env, G = geom(W, H), u = G.u, ar = lang === "ar";
  const F = ar ? "TplAmiri" : "TplCinzel", FW = ar ? 700 : 600, FS = ar ? "TplAmiri" : "TplMontserrat", B = beats(D);
  const hasF = (copy.features || []).filter(Boolean).length > 0, L = layout();
  function layout() {
    const o = G.ori, r = {};
    if (o === "land") {
      const px = rtl ? 0.29 : 0.71, tx0 = rtl ? W * 0.52 : W * 0.06, tx1 = rtl ? W * 0.94 : W * 0.48, al = rtl ? "right" : "left", tx = rtl ? tx1 : tx0;
      Object.assign(r, { col: true, al, tx, tw: tx1 - tx0, prod: { cx: W * px, baseY: H * 0.73, maxW: W * 0.36, maxH: H * 0.62 }, title: { y: H * 0.20, size: 92 * u }, sub: { y: H * 0.355 }, div: { y: H * 0.42 }, feat: { y: H * 0.47, step: H * 0.068 }, price: { y: H * 0.765 }, cta: { y: H * 0.885, w: Math.min(W * 0.30, 520 * u) }, brand: { y: H * 0.95 } });
    } else {
      const k = { sq: { t: 0.095, s: 0.165, d: 0.198, f: 0.228, pb: 0.65, ph: 0.385, ph0: 0.44, pw: 0.64, pr: 0.825, c: 0.905, b: 0.948 }, por: { t: 0.09, s: 0.15, d: 0.18, f: 0.205, pb: 0.65, ph: 0.385, ph0: 0.44, pw: 0.74, pr: 0.815, c: 0.9, b: 0.955 }, tall: { t: 0.085, s: 0.135, d: 0.16, f: 0.185, pb: 0.64, ph: 0.375, ph0: 0.43, pw: 0.86, pr: 0.785, c: 0.87, b: 0.94 } }[o];
      Object.assign(r, { col: false, al: "center", tx: W / 2, tw: W * 0.86, prod: { cx: W / 2, baseY: H * k.pb, maxW: W * k.pw, maxH: H * (hasF ? k.ph : k.ph0) }, title: { y: H * k.t, size: (o === "tall" ? 104 : 100) * u }, sub: { y: H * k.s }, div: { y: H * k.d }, feat: { y: H * k.f }, price: { y: H * k.pr }, cta: { y: H * k.c, w: Math.min(W * 0.62, 560 * u) }, brand: { y: H * k.b } });
    }
    return r;
  }
  const { dw, dh } = productRect(product, L.prod.maxW, L.prod.maxH), pl = prepProduct(makeCanvas, product, dw, dh, { keyLeft: true, rim: "#ffe9b8", rimA: 0.32 });
  const cx = L.prod.cx, baseY = L.prod.baseY, podRx = Math.max(dw * 0.66, W * (G.ori === "land" ? 0.12 : 0.2)), podRy = podRx * 0.17, podH = H * (G.ori === "land" ? 0.06 : 0.04);
  const podTop = baseY - podRy * 0.25; // سطح المنصة (مركز القطع الناقص)
  const rand = rng(seed + 7);

  /* ---------- الخلفية الثابتة ---------- */
  const bg = makeCanvas(W, H), b = bg.getContext("2d");
  { const g = b.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#0e0b08"); g.addColorStop(0.55, "#1a130c"); g.addColorStop(1, "#050403"); b.fillStyle = g; b.fillRect(0, 0, W, H);
    // ضوء مسلّط دافئ خلف المنتج
    glow(b, cx, baseY - dh * 0.55, Math.max(W, H) * 0.62, "#d9a850", 0.34, "source-over");
    glow(b, cx, baseY - dh * 0.55, Math.max(W, H) * 0.28, "#ffe2a8", 0.18, "lighter");
    // جدار مخدّد (flute): أعمدة ضوء/ظل ناعمة
    const sw = 46 * u; for (let x = 0, i = 0; x < W; x += sw, i++) { const g2 = b.createLinearGradient(x, 0, x + sw, 0); g2.addColorStop(0, "rgba(255,226,160,0.055)"); g2.addColorStop(0.5, "rgba(0,0,0,0)"); g2.addColorStop(1, "rgba(0,0,0,0.20)"); b.fillStyle = g2; b.fillRect(x, 0, sw, podTop); }
    // أرضية رخام لامعة
    const fy = podTop - podRy * 0.2; const fg = b.createLinearGradient(0, fy, 0, H); fg.addColorStop(0, "#241b10"); fg.addColorStop(0.35, "#120d08"); fg.addColorStop(1, "#050403"); b.fillStyle = fg; b.fillRect(0, fy, W, H - fy);
    const hl = b.createLinearGradient(0, fy - 2, 0, fy + 8 * u); hl.addColorStop(0, "rgba(246,227,168,0.55)"); hl.addColorStop(1, "rgba(246,227,168,0)"); b.fillStyle = hl; b.fillRect(0, fy - 2, W, 10 * u);
    // عروق ذهبية دقيقة
    b.save(); b.beginPath(); b.rect(0, fy, W, H - fy); b.clip(); b.strokeStyle = "rgba(217,180,95,0.055)"; b.lineWidth = 1.1 * u;
    for (let i = 0; i < 7; i++) { let x = rand() * W, y = fy + rand() * (H - fy); b.beginPath(); b.moveTo(x, y); for (let k = 0; k < 4; k++) { const nx = x + (rand() - 0.2) * 260 * u, ny = y + (rand() - 0.2) * 70 * u; b.quadraticCurveTo(x + (nx - x) * 0.5, y + (rand() - 0.5) * 90 * u, nx, ny); x = nx; y = ny; } b.stroke(); } b.restore();
    // بقعة ضوء على الأرض
    b.save(); b.translate(cx, podTop + podH * 0.9); b.scale(1, 0.2); const lp = b.createRadialGradient(0, 0, 0, 0, 0, W * 0.5); lp.addColorStop(0, "rgba(246,214,140,0.30)"); lp.addColorStop(1, "rgba(246,214,140,0)"); b.fillStyle = lp; b.beginPath(); b.arc(0, 0, W * 0.5, 0, 7); b.fill(); b.restore();
    // المنصة: أسطوانة سوداء لامعة بإطار ذهبي
    const sideG = b.createLinearGradient(cx - podRx, 0, cx + podRx, 0); sideG.addColorStop(0, "#050403"); sideG.addColorStop(0.3, "#24190d"); sideG.addColorStop(0.55, "#120d07"); sideG.addColorStop(1, "#030302");
    b.fillStyle = sideG; b.beginPath(); b.moveTo(cx - podRx, podTop); b.lineTo(cx - podRx, podTop + podH); b.ellipse(cx, podTop + podH, podRx, podRy, 0, Math.PI, 0, true); b.lineTo(cx + podRx, podTop); b.closePath(); b.fill();
    b.strokeStyle = hex(GOLD, 0.9); b.lineWidth = 2.4 * u; b.beginPath(); b.ellipse(cx, podTop + podH, podRx, podRy, 0, 0, Math.PI); b.stroke();
    b.strokeStyle = hex(GOLD_L, 0.35); b.lineWidth = 1.2 * u; b.beginPath(); b.ellipse(cx, podTop + podH * 0.55, podRx, podRy, 0, 0, Math.PI); b.stroke();
    const topG = b.createRadialGradient(cx - podRx * 0.3, podTop - podRy * 0.4, 0, cx, podTop, podRx); topG.addColorStop(0, "#4a3920"); topG.addColorStop(0.6, "#21180d"); topG.addColorStop(1, "#0d0a06"); b.fillStyle = topG; b.beginPath(); b.ellipse(cx, podTop, podRx, podRy, 0, 0, 7); b.fill();
    b.strokeStyle = hex(GOLD_L, 0.95); b.lineWidth = 3 * u; b.beginPath(); b.ellipse(cx, podTop, podRx, podRy, 0, 0, 7); b.stroke();
    // انعكاس المنتج على سطح المنصة
    b.save(); b.beginPath(); b.ellipse(cx, podTop, podRx - 2, podRy - 1, 0, 0, 7); b.clip(); b.globalAlpha = 0.33; b.drawImage(pl.refl, cx - dw / 2, baseY - podRy * 0.25 + 1, dw, pl.refl.height); b.restore();
  }
  { const t1 = b.createLinearGradient(0, 0, 0, H * 0.34); t1.addColorStop(0, "rgba(0,0,0,0.55)"); t1.addColorStop(1, "rgba(0,0,0,0)"); b.fillStyle = t1; b.fillRect(0, 0, W, H * 0.34); const t2 = b.createLinearGradient(0, H * 0.72, 0, H); t2.addColorStop(0, "rgba(0,0,0,0)"); t2.addColorStop(1, "rgba(0,0,0,0.6)"); b.fillStyle = t2; b.fillRect(0, H * 0.72, W, H * 0.28); }
  const grn = grain(makeCanvas, W, H, seed, 0.05);
  const dust = Array.from({ length: 22 }, () => ({ x: rand() * W, y: rand() * H * 1.2, s: (14 + rand() * 34) * u, r: (1.2 + rand() * 2.6) * u, ph: rand() * 6.28, z: rand() }));

  const featItems = (copy.features || []).filter(Boolean).slice(0, 3);
  const cta = copy.cta || (ar ? "اطلب الآن" : "ORDER NOW");
  const disc = discountOf(copy), cur = currencyOf(lang, copy);

  const goldGrad = (c, y0, y1) => { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, GOLD_L); g.addColorStop(0.5, GOLD); g.addColorStop(1, GOLD_D); return g; };

  function frame(c, t) {
    c.save(); c.clearRect(0, 0, W, H);
    // الكاميرا: اقتراب بطيء + تراجع كاشف عند ظهور العرض
    const k = t / D, cam = 1.09 - 0.09 * eOut5(prog(t, 0, 2.6 * D / 15)) + 0.05 * eInOut(prog(t, 2.6 * D / 15, 7 * D / 15)) - 0.04 * eInOut(prog(t, 7 * D / 15, 9.5 * D / 15)) + 0.035 * eInOut(prog(t, 9.5 * D / 15, D));
    const pan = Math.sin(t * 0.35) * 6 * u;
    c.translate(W / 2 + pan, H * 0.55); c.scale(cam, cam); c.translate(-W / 2, -H * 0.55);
    c.drawImage(bg, 0, 0);
    // أشعة ضوء بطيئة
    c.save(); c.globalCompositeOperation = "lighter";
    for (let i = 0; i < 3; i++) { const bx = W * (0.3 + i * 0.2) + Math.sin(t * 0.25 + i * 2) * 40 * u, wdt = W * (0.10 + i * 0.03); const g = c.createLinearGradient(0, 0, 0, podTop); g.addColorStop(0, `rgba(255,226,160,${0.10 - i * 0.02})`); g.addColorStop(1, "rgba(255,226,160,0)"); c.fillStyle = g; c.beginPath(); c.moveTo(bx - wdt * 0.2, 0); c.lineTo(bx + wdt * 0.2, 0); c.lineTo(cx + (bx - cx) * 0.4 + wdt, podTop); c.lineTo(cx + (bx - cx) * 0.4 - wdt, podTop); c.closePath(); c.fill(); }
    c.restore();
    // وميض يمر على حافة المنصة فقط
    { const sp = ((t * 0.18) % 1.6) - 0.3, sx = cx - podRx + (2 * podRx) * sp; c.save(); c.beginPath(); c.ellipse(cx, podTop, podRx + 3, podRy + 2, 0, 0, 7); c.ellipse(cx, podTop, podRx - 6, podRy - 4, 0, 0, 7); c.clip("evenodd"); const g = c.createLinearGradient(sx - 90 * u, 0, sx + 90 * u, 0); g.addColorStop(0, "rgba(255,240,200,0)"); g.addColorStop(0.5, "rgba(255,244,214,0.9)"); g.addColorStop(1, "rgba(255,240,200,0)"); c.fillStyle = g; c.fillRect(sx - 90 * u, podTop - podRy - 4, 180 * u, podRy * 2 + 8); c.restore(); }
    // المنتج: يهبط على المنصة مع توهج ذهبي لحظة الوصول
    const pp = eOut5(prog(t, B.prod[0], B.prod[1])), py = (1 - pp) * -70 * u, pa = clamp(pp * 1.4);
    glow(c, cx, baseY - dh * 0.5, dh * 0.75, "#f0c46a", 0.10 + 0.05 * Math.sin(t * 1.3) + 0.25 * (1 - Math.abs(prog(t, B.prod[1] - 0.3, B.prod[1] + 0.9) * 2 - 1)) * (t > B.prod[0] ? 1 : 0), "lighter");
    contactShadow(c, cx, baseY + 2 * u, dw * 1.05, { alpha: 0.7 * pa, squash: 0.12 });
    c.save(); c.globalAlpha = pa; c.translate(cx, baseY + py); c.scale(0.94 + 0.06 * pp, 0.94 + 0.06 * pp); c.drawImage(pl.lit, -dw / 2, -dh, dw, dh); c.restore();
    // غبار ذهبي
    c.save(); c.globalCompositeOperation = "lighter";
    for (const p of dust) { const y = ((p.y - p.s * t) % (H * 1.2) + H * 1.2) % (H * 1.2) - H * 0.1, tw = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * (1 + p.z * 2) + p.ph)); const a = tw * (0.3 + 0.7 * p.z) * 0.42; const g = c.createRadialGradient(p.x, y, 0, p.x, y, p.r * 3.2); g.addColorStop(0, `rgba(255,232,170,${a})`); g.addColorStop(1, "rgba(255,232,170,0)"); c.fillStyle = g; c.beginPath(); c.arc(p.x, y, p.r * 3.2, 0, 7); c.fill(); }
    c.restore();
    c.restore();
    // طبقة الفيلم (تظليل الأطراف + حبيبات) فوق المشهد وتحت النص
    c.save(); vignette(c, W, H, 0.62, 0.38); c.globalAlpha = 0.5; c.globalCompositeOperation = "overlay"; c.fillStyle = c.createPattern(grn, "repeat"); c.fillRect(0, 0, W, H); c.restore();
    ui(c, t);
    // لوح البدء: يرفع الستارة من الأسود
    const fade = 1 - prog(t, 0, 0.7); if (fade > 0) { c.fillStyle = `rgba(0,0,0,${fade})`; c.fillRect(0, 0, W, H); }
    const fo = prog(t, D - 0.5, D); if (fo > 0) { c.fillStyle = `rgba(0,0,0,${fo})`; c.fillRect(0, 0, W, H); }
  }

  function ui(c, t) {
    // إطار ذهبي رفيع يرسم نفسه
    { const m = 34 * u, p = eOut(prog(t, 0.2, 2.2)); c.save(); c.strokeStyle = hex(GOLD, 0.55); c.lineWidth = 1.6 * u; const P = (W - 2 * m) * 2 + (H - 2 * m) * 2, len = P * p; c.setLineDash([len, P]); c.strokeRect(m, m, W - 2 * m, H - 2 * m); c.setLineDash([]);
      if (p > 0.98) { const q = 18 * u; c.strokeStyle = hex(GOLD_L, 0.8); c.lineWidth = 2.2 * u; for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) { c.beginPath(); c.moveTo(x + sx * q, y + sy * 8 * u); c.lineTo(x + sx * 8 * u, y + sy * 8 * u); c.lineTo(x + sx * 8 * u, y + sy * q); c.stroke(); } } c.restore(); }
    const al = L.al, tx = L.tx, tw = L.tw;
    // العنوان
    { const pt = eOut(prog(t, B.title[0], B.title[1])); if (pt > 0) { const str = ar ? copy.title : String(copy.title).toUpperCase(); let size = L.title.size; const ls = ar ? 0 : 6 * u; const lines = wrap(c, str, F, size, FW, tw, 2, ls); size = Math.min(size, ...lines.map((s) => fit(c, s, F, size, FW, tw, ls))); const lh = size * 1.12, y0 = L.title.y - ((lines.length - 1) * lh) / 2;
        lines.forEach((s, i) => text(c, s, tx, y0 + i * lh + (1 - pt) * 26 * u, { font: F, size, weight: FW, align: al, rtl, ls: ls * (1 + (1 - pt) * 1.4), alpha: pt, grad: goldGrad(c, y0 - size * 0.6, y0 + lines.length * lh), shadow: { color: "rgba(0,0,0,0.6)", blur: 18 * u, y: 5 * u } }));
        L._tl = lines.length; L._ts = size; } }
    const offY = ((L._tl || 1) - 1) * (L._ts || L.title.size) * 0.56;
    // العنوان الفرعي + الفاصل
    { const ps = eOut(prog(t, B.sub[0], B.sub[1])); const subTxt = copy.subtitle; if (subTxt && ps > 0) text(c, ar ? subTxt : subTxt.toUpperCase(), tx, L.sub.y + offY + (1 - ps) * 14 * u, { font: FS, size: (ar ? 44 : 28) * u, weight: ar ? 700 : 500, color: "#f3e4b8", align: al, rtl, ls: ar ? 0 : 5 * u, alpha: ps, maxW: tw, shadow: { color: "rgba(0,0,0,0.85)", blur: 12 * u } });
      const dv = eOut(prog(t, B.sub[0] + 0.2, B.sub[1] + 0.6)); if (dv > 0) { const y = L.div.y + offY, half = Math.min(tw * 0.28, 210 * u) * dv, x0 = L.col ? (al === "left" ? tx + half : tx - half) : tx; c.save(); c.strokeStyle = hex(GOLD, 0.85); c.lineWidth = 1.5 * u; c.beginPath(); c.moveTo(x0 - half, y); c.lineTo(x0 - 12 * u, y); c.moveTo(x0 + 12 * u, y); c.lineTo(x0 + half, y); c.stroke(); c.fillStyle = hex(GOLD_L, 0.95); c.beginPath(); c.moveTo(x0, y - 7 * u); c.lineTo(x0 + 7 * u, y); c.lineTo(x0, y + 7 * u); c.lineTo(x0 - 7 * u, y); c.closePath(); c.fill(); c.restore(); } }
    // المزايا
    if (featItems.length) {
      const fsz = (ar ? 40 : 26) * u, fw = ar ? 700 : 600, ls = ar ? 0 : 3 * u;
      const pr = featItems.map((_, i) => eOut(prog(t, B.feat[i], B.feat[i] + 0.7)));
      if (!L.col) { const ws = featItems.map((s) => textW(c, ar ? s : s.toUpperCase(), FS, fsz, fw, ls)), gap = 42 * u, tot = ws.reduce((a, b) => a + b, 0) + gap * (featItems.length - 1); const y = L.feat.y + offY;
        // نرسم بالترتيب البصري: RTL يبدأ من اليمين
        let cursor = rtl ? W / 2 + tot / 2 : W / 2 - tot / 2;
        featItems.forEach((s, i) => { const w = ws[i], xc = rtl ? cursor - w / 2 : cursor + w / 2; text(c, ar ? s : s.toUpperCase(), xc, y + (1 - pr[i]) * 10 * u, { font: FS, size: fsz, weight: fw, color: "#f6e9c4", align: "center", rtl, ls, alpha: pr[i], shadow: { color: "rgba(0,0,0,0.85)", blur: 12 * u } }); if (i < featItems.length - 1) { const dx = rtl ? cursor - w - gap / 2 : cursor + w + gap / 2; c.save(); c.globalAlpha = pr[i]; c.fillStyle = hex(GOLD, 0.9); c.beginPath(); c.moveTo(dx, y - 6 * u); c.lineTo(dx + 6 * u, y); c.lineTo(dx, y + 6 * u); c.lineTo(dx - 6 * u, y); c.fill(); c.restore(); } cursor += rtl ? -(w + gap) : w + gap; }); }
      else featItems.forEach((s, i) => { const y = L.feat.y + i * L.feat.step; const p = pr[i]; c.save(); c.globalAlpha = p; const bx = al === "left" ? tx + 9 * u : tx - 9 * u; c.fillStyle = hex(GOLD, 0.95); c.beginPath(); c.moveTo(bx, y - 7 * u); c.lineTo(bx + 7 * u, y); c.lineTo(bx, y + 7 * u); c.lineTo(bx - 7 * u, y); c.fill(); c.restore(); text(c, ar ? s : s.toUpperCase(), al === "left" ? tx + 34 * u : tx - 34 * u, y + (1 - p) * 8 * u, { font: FS, size: fsz, weight: fw, color: "#f6e9c4", align: al, rtl, ls, alpha: p, shadow: { color: "rgba(0,0,0,0.85)", blur: 12 * u } }); });
    }
    // السعر
    const pr = eOut(prog(t, B.price[0], B.price[1]));
    if (pr > 0 && copy.price) {
      const main = money(copy.price, lang), old = disc ? money(copy.oldPrice, lang) : "", yy = L.price.y + (1 - pr) * 24 * u, nsz = (G.ori === "land" ? 104 : 92) * u, csz = nsz * 0.34;
      const nF = ar ? "TplAmiri" : "TplCinzel", nW = ar ? 700 : 600; const wn = textW(c, main, nF, nsz, nW), wc = textW(c, cur, nF, csz, 500) + 12 * u, tot = wn + wc;
      const cxp = L.col ? (al === "left" ? tx + tot / 2 : tx - tot / 2) : W / 2;
      // رقم + عملة (ترتيب بصري: العربية العملة يسار الرقم)
      const xn = rtl ? cxp + tot / 2 - wn / 2 : cxp - tot / 2 + wn / 2, xc = rtl ? cxp - tot / 2 + wc / 2 : cxp + tot / 2 - wc / 2;
      text(c, main, xn, yy, { font: nF, size: nsz, weight: nW, align: "center", rtl, grad: goldGrad(c, yy - nsz * 0.5, yy + nsz * 0.5), alpha: pr, shadow: { color: "rgba(217,168,80,0.45)", blur: 30 * u } });
      text(c, cur, xc, yy + nsz * 0.12, { font: nF, size: csz, weight: 500, color: GOLD_L, align: "center", rtl, alpha: pr });
      if (old) { const osz = nsz * 0.42, ow = textW(c, old + " " + cur, nF, osz, 400), oy = yy - nsz * 0.78; text(c, old + " " + cur, cxp, oy, { font: nF, size: osz, weight: 400, color: "#9a8660", align: "center", rtl, alpha: pr * 0.95 }); c.save(); c.globalAlpha = pr; c.strokeStyle = "#c9b27c"; c.lineWidth = 2.2 * u; c.beginPath(); c.moveTo(cxp - ow / 2 - 6 * u, oy + 2 * u); c.lineTo(cxp + ow / 2 + 6 * u, oy - 2 * u); c.stroke(); c.restore(); }
    }
    // ختم الخصم
    const pd = prog(t, B.disc[0], B.disc[1]);
    if (pd > 0 && disc) { const r = Math.min(W, H) * (G.ori === "land" ? 0.085 : 0.078), side = rtl ? -1 : 1, bx = cx + side * (dw * 0.5 + r * (G.ori === "land" ? 0.9 : 0.55)) , by = baseY - dh * 0.72; const s = eBack(pd, 2.2), a = clamp(pd * 3);
      c.save(); c.translate(Math.min(W - r - 40 * u, Math.max(r + 40 * u, bx)), by); c.rotate((1 - pd) * -0.5 + 0.12 * side); c.scale(s, s); c.globalAlpha = a;
      glow(c, 0, 0, r * 1.8, "#f0c46a", 0.22);
      const g = c.createLinearGradient(-r, -r, r, r); g.addColorStop(0, GOLD_L); g.addColorStop(0.5, GOLD); g.addColorStop(1, GOLD_D);
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.fillStyle = "#120d08"; c.beginPath(); c.arc(0, 0, r * 0.88, 0, 7); c.fill(); c.strokeStyle = hex(GOLD_L, 0.8); c.lineWidth = 1.5 * u; c.beginPath(); c.arc(0, 0, r * 0.8, 0, 7); c.stroke();
      const pct = (ar ? "٪" : "%"); const num = ar ? money(String(disc), "ar") : String(disc);
      text(c, ar ? num + pct : "-" + num + pct, 0, -r * 0.08, { font: F, size: r * 0.78, weight: 700, align: "center", rtl: false, grad: goldGrad(c, -r * 0.5, r * 0.4) });
      text(c, ar ? "خصم" : "OFF", 0, r * 0.5, { font: FS, size: r * (ar ? 0.34 : 0.26), weight: 600, color: GOLD_L, align: "center", rtl, ls: ar ? 0 : 5 * u });
      c.restore(); }
    // زر الطلب
    const pc = prog(t, B.cta[0], B.cta[1]);
    if (pc > 0) { const w = L.cta.w, h = 66 * u, y = L.cta.y + (1 - eOut(pc)) * 20 * u, x = L.col ? (al === "left" ? tx + w / 2 : tx - w / 2) : W / 2; const a = eOut(pc);
      c.save(); c.globalAlpha = a; c.translate(x, y); const pulse = 1 + 0.012 * Math.sin(t * 3) * (t > B.cta[1] ? 1 : 0); c.scale(pulse, pulse);
      const rr = h / 2; c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, rr); const gf = c.createLinearGradient(-w / 2, 0, w / 2, 0); gf.addColorStop(0, "rgba(217,180,95,0.22)"); gf.addColorStop(1, "rgba(217,180,95,0.08)"); c.fillStyle = gf; c.fill(); c.strokeStyle = hex(GOLD, 0.95); c.lineWidth = 2.4 * u; c.stroke();
      c.save(); c.clip(); const sw = ((t - B.cta[1]) % 3) / 3; if (t > B.cta[1] && sw < 0.5) { const sx = -w / 2 + (w + 140 * u) * (sw / 0.5) - 70 * u; const g = c.createLinearGradient(sx - 40 * u, 0, sx + 40 * u, 0); g.addColorStop(0, "rgba(255,240,200,0)"); g.addColorStop(0.5, "rgba(255,244,214,0.35)"); g.addColorStop(1, "rgba(255,240,200,0)"); c.fillStyle = g; c.fillRect(sx - 40 * u, -h / 2, 80 * u, h); } c.restore();
      text(c, ar ? cta : cta.toUpperCase(), 0, 2 * u, { font: F, size: (ar ? 40 : 32) * u, weight: ar ? 700 : 700, color: GOLD_L, align: "center", rtl, ls: ar ? 0 : 6 * u, maxW: w * 0.85 });
      c.restore(); }
    // العلامة
    const pb = eOut(prog(t, B.brand[0], B.brand[1]));
    if (pb > 0 && (copy.shopName || copy.contact)) { const s = [copy.shopName, copy.contact].filter(Boolean).join("  ·  "); const bx = L.col ? (al === "left" ? tx : tx) : W / 2; text(c, ar ? s : s.toUpperCase(), bx, L.brand.y, { font: FS, size: (ar ? 34 : 22) * u, weight: 600, color: "#dcc891", align: L.col ? al : "center", rtl, ls: ar ? 0 : 6 * u, alpha: pb * 0.9 }); }
  }
  return { frame, W, H };
}

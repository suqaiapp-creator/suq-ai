import { clamp, lerp, prog, eOut, eOut5, eInOut, rng, text, textW, fit, wrap, grain, vignette, geom, money, currencyOf, discountOf } from "./core.js";

/*
 * قالب «مشهد فوتوغرافي» (مقهى): خلفية طاولة خشب بعمق ميدان ومصدر ضوء نافذة، المنتج صورته الحقيقية (قصّ تلقائي) مع ظل طبيعي،
 * ثلاث لقطات مختلفة (تقديم / تفاصيل / عرض وسعر). بلا دوائر ولا شارات ولا جسيمات لامعة.
 * الخلفية: مكتبة public/templates/cafe/library (سطح CC0 ممسوح حقيقي + عمق ميدان؛ انظر LICENSES.md هناك).
 * لا يستخدم ctx.filter (غير مدعوم في Safari): كل التمويه محسوب مسبقاً بالتصغير/التكبير.
 */
const CREAM = "#f7ecd9", GOLD = "#e3b25a", DIM = "#cdb899";

function blurred(mk, src, w, h, r) { // تمويه تقريبي: تصغير ثم تكبير تدريجي
  const f = Math.max(1, r / 1.6); let cw = Math.max(2, Math.round(w / f)), ch = Math.max(2, Math.round(h / f));
  let cur = mk(cw, ch), c = cur.getContext("2d"); c.imageSmoothingQuality = "high"; c.drawImage(src, 0, 0, cw, ch);
  while (cw < w || ch < h) { const nw = Math.min(w, Math.round(cw * 1.6)), nh = Math.min(h, Math.round(ch * 1.6)), n = mk(nw, nh), nc = n.getContext("2d"); nc.imageSmoothingQuality = "high"; nc.drawImage(cur, 0, 0, nw, nh); cur = n; cw = nw; ch = nh; }
  return cur;
}

export function createPhoto(env) {
  const { W, H, lang, rtl, copy, product, makeCanvas, D, seed, assets, opts } = env, STEAM = !(opts && opts.steam === false), G = geom(W, H), u = G.u, ar = lang === "ar", rand = rng(seed + 5), k = D / 15;
  const plate = assets && assets.plate, PS = plate ? plate.width : 1800;
  const FT = ar ? "TplTajawal" : "TplMontserrat", FW = ar ? 800 : 600;
  const pw = product.naturalWidth || product.width, ph = product.naturalHeight || product.height;

  // --- المنتج: إضاءة متوافقة مع المشهد + ظلال من القناع الشفاف
  const lit = makeCanvas(pw, ph), lc = lit.getContext("2d"); lc.drawImage(product, 0, 0);
  lc.globalCompositeOperation = "source-atop";
  let g = lc.createLinearGradient(0, 0, pw, ph); g.addColorStop(0, "rgba(255,226,180,0.16)"); g.addColorStop(0.55, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(20,8,0,0.26)"); lc.fillStyle = g; lc.fillRect(0, 0, pw, ph);
  const sil = makeCanvas(pw, ph), sc = sil.getContext("2d"); sc.drawImage(product, 0, 0); sc.globalCompositeOperation = "source-in"; sc.fillStyle = "#000"; sc.fillRect(0, 0, pw, ph);
  const padS = 60, silP = makeCanvas(pw + padS * 2, ph + padS * 2); silP.getContext("2d").drawImage(sil, padS, padS);
  const shSoft = blurred(makeCanvas, silP, silP.width, silP.height, 30), shTight = blurred(makeCanvas, silP, silP.width, silP.height, 8);
  const prodBlur = blurred(makeCanvas, lit, pw, ph, 10);
  const plateBlur = plate ? blurred(makeCanvas, plate, PS, PS, 26) : null;
  // ضوء نافذة (شرائح ستارة) يمرّ على الطاولة ببطء
  const gobo = makeCanvas(Math.round(W * 1.6), Math.round(H * 1.2)), gc = gobo.getContext("2d");
  { gc.save(); gc.translate(gobo.width * 0.5, gobo.height * 0.5); gc.rotate(-0.55); const bw = 95 * u; for (let i = -7; i < 7; i++) { gc.fillStyle = "rgba(255,226,170,1)"; gc.fillRect(i * bw * 3.4, -gobo.height, bw, gobo.height * 2); } gc.restore(); }
  const goboB = blurred(makeCanvas, gobo, gobo.width, gobo.height, 46 * u);
  const grn = grain(makeCanvas, W, H, seed, 0.05);

  // --- مواضع الخلفية: plate مغطّي للإطار، مع كاميرا (مركز/تقريب)
  const baseK = Math.max(W, H) / PS * (H > W ? 1.0 : 1.0);
  function cam(c, img, px, py, z, flip) { c.save(); c.translate(W / 2, H / 2); c.scale((flip ? -1 : 1) * z * baseK, z * baseK); c.translate(-px, -py); c.drawImage(img, 0, 0); c.restore(); }
  const S2 = (px, py, cx, cy, z, flip) => [W / 2 + (flip ? -1 : 1) * (px - cx) * z * baseK, H / 2 + (py - cy) * z * baseK];

  function steam(c, x, y, wS, t, a) {
    if (!STEAM) return; // منتجات غير المشروبات: بلا بخار
    c.save(); c.globalCompositeOperation = "screen"; const N = 12;
    for (let i = 0; i < N; i++) {
      const p = (t * 0.16 + i / N) % 1, yy = y - p * wS * 0.95, xx = x + Math.sin(p * 4.2 + i * 1.9) * wS * 0.055 * (0.6 + p * 1.6) + (i % 3 - 1) * wS * 0.04, r = wS * (0.05 + 0.12 * p), al = a * 0.11 * Math.pow(Math.sin(Math.PI * p), 1.4);
      c.save(); c.translate(xx, yy); c.scale(0.62, 1.5); const gr = c.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, `rgba(255,246,232,${al})`); gr.addColorStop(1, "rgba(255,246,232,0)"); c.fillStyle = gr; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.restore();
    }
    c.restore();
  }
  // الكوب بظل طبيعي: ضوء من أعلى اليسار → ظل لأسفل اليمين، مع ظل تماس ضيّق
  function cup(c, cxs, cys, wS, flipLight) {
    const s = wS / pw, dw = pw * s, dh = ph * s, x0 = cxs - dw / 2, y0 = cys - dh / 2, lx = (flipLight ? -1 : 1);
    c.save(); c.globalAlpha = 0.5; c.drawImage(shSoft, x0 - padS * s + lx * dw * 0.07, y0 - padS * s + dh * 0.075, silP.width * s, silP.height * s * 0.97); c.restore();
    c.save(); c.globalAlpha = 0.55; c.drawImage(shTight, x0 - padS * s + lx * dw * 0.018, y0 - padS * s + dh * 0.022, silP.width * s, silP.height * s); c.restore();
    c.drawImage(lit, x0, y0, dw, dh);
    return { x0, y0, dw, dh, s };
  }
  const ink = { shadow: { color: "rgba(0,0,0,0.55)", blur: 18 * u } };
  const reveal = (t, a, d = 0.9) => eOut(prog(t, a, a + d));
  const al = rtl ? "right" : "left", tx = rtl ? W * 0.925 : W * 0.075, tw = W * 0.85;
  const title = ar ? copy.title : String(copy.title || "").toUpperCase(), cur = currencyOf(lang, copy), disc = discountOf(copy);

  // ================= لقطة 1: تقديم المنتج =================
  function shot1(c, t) {
    const z = 1.0 + 0.075 * eInOut(prog(t, 0, 5.4)), cx = PS * 0.5, cy = PS * 0.5;
    cam(c, plate, cx, cy, z, false);
    // ضوء ستارة
    c.save(); c.globalCompositeOperation = "screen"; c.globalAlpha = 0.11; c.drawImage(goboB, -W * 0.3 + Math.sin(t * 0.25) * 40 * u, H * 0.08, goboB.width, goboB.height); c.restore();
    const [px, py] = S2(PS * 0.5, PS * 0.60, cx, cy, z, false), ent = eOut5(prog(t, 0.1, 1.6));
    const wS = W * 0.60 * (0.94 + 0.06 * ent), r = cup(c, px, py + (1 - ent) * -24 * u, wS, false);
    c.save(); c.globalAlpha = 0.0; c.restore();
    steam(c, r.x0 + r.dw * 0.50, r.y0 + r.dh * 0.38, r.dw, t, ent);
    // العنوان فوق الخلفية الداكنة
    const sz = fit(c, title, FT, (ar ? 176 : 112) * u, FW, tw, ar ? 0 : 6 * u), p = reveal(t, 0.7, 1.0);
    text(c, title, tx, H * 0.135 + (1 - p) * 26 * u, { font: FT, size: sz, weight: FW, color: CREAM, align: al, rtl, ls: ar ? 0 : 6 * u, alpha: p, ...ink });
    if (copy.subtitle) text(c, ar ? copy.subtitle : copy.subtitle.toUpperCase(), tx, H * 0.215, { font: FT, size: (ar ? 40 : 24) * u, weight: ar ? 500 : 500, color: GOLD, align: al, rtl, ls: ar ? 0 : 5 * u, alpha: reveal(t, 1.3, 0.9), maxW: tw, ...ink });
    // خط ذهبي رفيع يرسم نفسه
    { const lp = eOut(prog(t, 1.2, 2.4)), y = H * (copy.subtitle ? 0.255 : 0.215), lw = 150 * u * lp; c.fillStyle = GOLD; c.fillRect(rtl ? tx - lw : tx, y, lw, 3 * u); }
  }
  // ================= لقطة 2: إبراز التفاصيل (ماكرو بعمق ميدان) =================
  function shot2(c, t) {
    const z = 1.3; cam(c, plateBlur, PS * 0.55, PS * 0.55, z, false);
    c.save(); c.globalCompositeOperation = "multiply"; c.fillStyle = "rgba(60,30,12,0.55)"; c.fillRect(0, 0, W, H); c.restore();
    c.save(); c.globalCompositeOperation = "screen"; c.globalAlpha = 0.09; c.drawImage(goboB, -W * 0.45 + t * 26 * u, H * 0.0, goboB.width, goboB.height); c.restore();
    const e = eInOut(prog(t, 0, 5.4)), sc = 1.55 + 0.30 * e, wS = W * 0.60 * sc;
    // نقطة التركيز (سطح القهوة) في إحداثيات المنتج
    const fx = 0.52, fy = 0.40, tx0 = W * (0.54 - 0.04 * e), ty0 = H * (0.50 + 0.02 * e);
    const cxs = tx0 - (fx - 0.5) * wS, cys = ty0 - (fy - 0.5) * wS * ph / pw;
    const s = wS / pw, dw = pw * s, dh = ph * s, x0 = cxs - dw / 2, y0 = cys - dh / 2;
    c.save(); c.globalAlpha = 0.45; c.drawImage(shSoft, x0 - padS * s + dw * 0.05, y0 - padS * s + dh * 0.07, silP.width * s, silP.height * s); c.restore();
    c.drawImage(prodBlur, x0, y0, dw, dh);
    // الطبقة الحادة: قناع بيضاوي ناعم حول سطح القهوة
    const m = makeCanvas(W, H), mc = m.getContext("2d"); mc.drawImage(lit, x0, y0, dw, dh);
    mc.globalCompositeOperation = "destination-in"; const rg = mc.createRadialGradient(tx0, ty0, W * 0.10, tx0, ty0, W * 0.46); rg.addColorStop(0, "rgba(0,0,0,1)"); rg.addColorStop(0.55, "rgba(0,0,0,0.9)"); rg.addColorStop(1, "rgba(0,0,0,0)"); mc.fillStyle = rg; mc.fillRect(0, 0, W, H);
    c.drawImage(m, 0, 0);
    steam(c, tx0 + W * 0.02, ty0 + H * 0.03, W * 0.8, t + 3, 1.35);
    // وهج دافئ على القهوة
    c.save(); c.globalCompositeOperation = "soft-light"; const wg = c.createRadialGradient(tx0 - W * 0.1, ty0 - H * 0.12, 0, tx0, ty0, W * 0.5); wg.addColorStop(0, "rgba(255,190,110,0.45)"); wg.addColorStop(1, "rgba(255,190,110,0)"); c.fillStyle = wg; c.fillRect(0, 0, W, H); c.restore();
    { const sg = c.createLinearGradient(0, H * 0.55, 0, H); sg.addColorStop(0, "rgba(10,5,2,0)"); sg.addColorStop(1, "rgba(10,5,2,0.72)"); c.fillStyle = sg; c.fillRect(0, H * 0.55, W, H * 0.45); }
    // نص خفيف أسفل الإطار: الاسم + المميزات (إن وُجدت) + اسم المتجر. لا ادعاءات مخترعة.
    const feats = (copy.features || []).filter(Boolean).slice(0, 3), by = H * 0.86 - feats.length * 54 * u;
    const p0 = reveal(t, 0.5, 0.9); text(c, title, tx, by, { font: FT, size: (ar ? 70 : 40) * u, weight: ar ? 800 : 300, color: CREAM, align: al, rtl, ls: ar ? 0 : 10 * u, alpha: p0, ...ink, maxW: tw });
    feats.forEach((f, i) => text(c, ar ? f : f.toUpperCase(), tx, by + (i + 1) * 54 * u + 6 * u, { font: FT, size: (ar ? 38 : 22) * u, weight: 500, color: DIM, align: al, rtl, ls: ar ? 0 : 4 * u, alpha: reveal(t, 1.4 + i * 0.5, 0.8), ...ink, maxW: tw }));
    if (copy.shopName) text(c, ar ? copy.shopName : copy.shopName.toUpperCase(), tx, H * 0.93, { font: FT, size: (ar ? 30 : 17) * u, weight: 500, color: GOLD, align: al, rtl, ls: ar ? 0 : 6 * u, alpha: reveal(t, 2.0, 0.9), ...ink });
  }
  // ================= لقطة 3: العرض والسعر =================
  function shot3(c, t) {
    const z = 1.10 - 0.05 * eInOut(prog(t, 0, 4.8)); cam(c, plate, PS * 0.5, PS * 0.53, z, true);
    c.save(); c.globalCompositeOperation = "screen"; c.globalAlpha = 0.09; c.drawImage(goboB, -W * 0.5 + t * 18 * u, H * 0.06, goboB.width, goboB.height); c.restore();
    const side = rtl ? 0.30 : 0.70, ent = eOut5(prog(t, 0, 1.4)), wS = W * 0.58 * (0.95 + 0.05 * ent) * (1 + 0.025 * eInOut(prog(t, 0, 4.8)));
    const r = cup(c, W * side + (rtl ? -1 : 1) * (1 - ent) * 30 * u, H * 0.58, wS, false); steam(c, r.x0 + r.dw * 0.5, r.y0 + r.dh * 0.38, r.dw, t + 7, 0.9);
    // عمود النص (الجهة المقابلة للمنتج)
    const x = rtl ? W * 0.955 : W * 0.045, colW = W * 0.43; const a2 = rtl ? "right" : "left", xo = rtl ? x - colW : x; // منطقة النص
    const nameSz = fit(c, title, FT, (ar ? 72 : 36) * u, ar ? 800 : 300, colW, ar ? 0 : 8 * u);
    text(c, title, x, H * 0.20, { font: FT, size: nameSz, weight: ar ? 800 : 300, color: CREAM, align: a2, rtl, ls: ar ? 0 : 8 * u, alpha: reveal(t, 0.3, 0.8), ...ink });
    { const lp = eOut(prog(t, 0.5, 1.4)), lw = 110 * u * lp; c.fillStyle = GOLD; c.fillRect(rtl ? x - lw : x, H * 0.235, lw, 3 * u); }
    const hasP = !!copy.price, main = money(copy.price, lang), old = disc ? money(copy.oldPrice, lang) : "";
    if (hasP) {
      const pp = reveal(t, 1.0, 0.9), nsz = fit(c, main, FT, (ar ? 250 : 190) * u, ar ? 800 : 200, colW * 0.62, 0), csz = (ar ? 54 : 34) * u;
      if (old) { const ot = old + " " + cur, osz = (ar ? 54 : 32) * u, ow = textW(c, ot, FT, osz, ar ? 500 : 300), oy = H * 0.355; text(c, ot, x, oy, { font: FT, size: osz, weight: ar ? 500 : 300, color: "#e2d0b2", align: a2, rtl, alpha: pp * 0.95, ...ink }); const sl = eOut(prog(t, 1.9, 2.5)); c.save(); c.globalAlpha = 0.9; c.strokeStyle = GOLD; c.lineWidth = 2.5 * u; const xs = rtl ? x : x, xe = rtl ? x - ow * sl : x + ow * sl; c.beginPath(); c.moveTo(xs, oy + 2 * u); c.lineTo(xe, oy + 2 * u); c.stroke(); c.restore(); }
      const ny = H * 0.505; text(c, main, x, ny, { font: FT, size: nsz, weight: ar ? 800 : 200, color: CREAM, align: a2, rtl, alpha: pp, ...ink });
      const nw = textW(c, main, FT, nsz, ar ? 800 : 200); text(c, cur, rtl ? x - nw - 22 * u : x + nw + 22 * u, ny + nsz * (ar ? 0.16 : 0.2), { font: FT, size: csz, weight: ar ? 800 : 500, color: GOLD, align: a2, rtl, ls: ar ? 0 : 4 * u, alpha: pp, ...ink });
      if (disc) text(c, ar ? `خصم ${money(String(disc), "ar")}٪` : `${disc}% OFF`, x, H * 0.645, { font: FT, size: (ar ? 56 : 30) * u, weight: ar ? 800 : 600, color: GOLD, align: a2, rtl, ls: ar ? 0 : 6 * u, alpha: reveal(t, 1.7, 0.9), ...ink });
    }
    // دعوة الشراء: نص بخط تحتي وسهم رفيع (بلا زر ولا دائرة)
    const cta = copy.cta || (ar ? "اطلب الآن" : "Order now"), pc = reveal(t, 3.7, 0.7), cs = (ar ? 54 : 28) * u, cl = ar ? cta : cta.toUpperCase(), cw = textW(c, cl, FT, cs, ar ? 800 : 600, ar ? 0 : 6 * u), cy = H * 0.79;
    text(c, cl, x, cy, { font: FT, size: cs, weight: ar ? 800 : 600, color: CREAM, align: a2, rtl, ls: ar ? 0 : 6 * u, alpha: pc, ...ink });
    c.save(); c.globalAlpha = pc; c.strokeStyle = GOLD; c.lineWidth = 3 * u; const ul = (cw + 60 * u) * eOut(prog(t, 4.0, 4.7)), uy = cy + cs * 0.72; c.beginPath(); c.moveTo(x, uy); c.lineTo(rtl ? x - ul : x + ul, uy); c.stroke(); const ax = rtl ? x - cw - 30 * u : x + cw + 30 * u, dir = rtl ? -1 : 1; if (ul > cw) { c.beginPath(); c.moveTo(ax - dir * 18 * u, uy - 12 * u); c.lineTo(ax + dir * 8 * u, uy); c.lineTo(ax - dir * 18 * u, uy + 12 * u); c.stroke(); } c.restore();
    { // بيانات المتجر والتواصل: سطر أساسي (الاسم · الهاتف) + سطر اختياري (الموقع · الحساب) إن وُجد في بيانات المتجر
      const l1 = [copy.shopName, copy.contact].filter(Boolean).join("   ·   "), l2 = [copy.location, copy.social ? "\u2066" + copy.social + "\u2069" : ""].filter(Boolean).join("   ·   "), fs = (ar ? 36 : 21) * u, fa = reveal(t, 2.6, 0.8);
      if (l1 || l2) { c.save(); c.globalAlpha = fa; c.fillStyle = GOLD; const lw = 70 * u; c.fillRect(rtl ? x - lw : x, H * (l2 ? 0.855 : 0.875), lw, 2 * u); c.restore(); }
      if (l1) text(c, l1, x, H * (l2 ? 0.905 : 0.925), { font: FT, size: fs, weight: ar ? 700 : 500, color: "#efe2c8", align: a2, rtl, ls: ar ? 0 : 3 * u, alpha: fa, maxW: colW * 1.1, ...ink });
      if (l2) text(c, l2, x, H * 0.955, { font: FT, size: fs * 0.82, weight: 500, color: DIM, align: a2, rtl, ls: ar ? 0 : 2 * u, alpha: fa, maxW: colW * 1.1, ...ink });
    }
  }

  // ===== المونتاج: ثلاث لقطات بانتقال تلاشٍ قصير مع دفع كاميرا =====
  const T1 = 5.2 * k, T2 = 10.2 * k, X = 0.6 * k;
  const off = makeCanvas(W, H), oc = off.getContext("2d");
  function frame(c, t) {
    c.save(); c.fillStyle = "#0b0704"; c.fillRect(0, 0, W, H);
    const draw = (fn, tt) => fn(c, tt);
    if (t < T1 - X) shot1(c, t);
    else if (t < T1) { shot1(c, t); const p = eInOut((t - (T1 - X)) / X); oc.clearRect(0, 0, W, H); shot2(oc, t - (T1 - X)); c.globalAlpha = p; c.drawImage(off, 0, 0); c.globalAlpha = 1; }
    else if (t < T2 - X) shot2(c, t - (T1 - X));
    else if (t < T2) { shot2(c, t - (T1 - X)); const p = eInOut((t - (T2 - X)) / X); oc.clearRect(0, 0, W, H); shot3(oc, t - (T2 - X)); c.globalAlpha = p; c.drawImage(off, 0, 0); c.globalAlpha = 1; }
    else shot3(c, t - (T2 - X));
    // وهج/تدرج لوني سينمائي خفيف + تظليل الأطراف + حبيبات فيلم
    c.save(); vignette(c, W, H, 0.42, 0.50); c.globalAlpha = 0.35; c.globalCompositeOperation = "overlay"; c.fillStyle = c.createPattern(grn, "repeat"); c.fillRect(0, 0, W, H); c.restore();
    const fi = 1 - prog(t, 0, 0.7 * k), fo = prog(t, D - 0.6 * k, D); const bl = Math.max(fi, fo); if (bl > 0) { c.fillStyle = `rgba(8,5,3,${bl})`; c.fillRect(0, 0, W, H); }
    c.restore();
  }
  return { frame, W, H };
}

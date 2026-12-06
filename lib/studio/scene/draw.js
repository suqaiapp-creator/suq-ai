import { clamp, lerp, easeOut, easeInOut, easeBack, rgba, mix, rng } from "./util";
import { paintEnv, paintPodium, paintDisc, paintFx, roundRectPath } from "./envs";

/*
 * رسم المشهد الإعلاني (صورة أو إطار فيديو) من «الخطة» التي أنتجها المدير الإبداعي.
 * نفس الكود يعمل في السيرفر (@napi-rs/canvas) وفي المتصفح (Canvas) — فالصورة والفيديو متطابقان.
 * t = null → الإطار النهائي الكامل (للصورة). t بالثواني → إطار فيديو، مع D = مدة الفيديو.
 */
const hasArabic = (s) => /[؀-ۿ]/.test(s || "");

/* ------------ النصوص ------------ */
function setFont(c, fonts, bold, size) { c.font = `${bold ? "700" : "400"} ${Math.round(size)}px ${bold ? fonts.bold : fonts.regular}`; }

function wrapLines(c, text, maxW, maxLines) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = []; let cur = "";
  for (const w of words) {
    const n = cur ? cur + " " + w : w;
    if (c.measureText(n).width > maxW && cur) { lines.push(cur); cur = w; } else cur = n;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) return [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(" ")];
  return lines;
}

function layoutText(c, fonts, text, box, size, bold, maxLines) {
  let s = size;
  for (let i = 0; i < 40; i++) {
    setFont(c, fonts, bold, s);
    c.direction = hasArabic(text) ? "rtl" : "ltr";
    const lines = wrapLines(c, text, box.width, maxLines);
    const fits = lines.every((l) => c.measureText(l).width <= box.width * 1.01) && lines.length * s * 1.25 <= box.height * 1.08;
    if (fits || s <= size * 0.5) return { lines, size: s };
    s -= Math.max(1, size * 0.04);
  }
  setFont(c, fonts, bold, s);
  return { lines: wrapLines(c, text, box.width, maxLines), size: s };
}

function drawText(c, fonts, spec, color, { bold = true, align, vAlign = "middle", alpha = 1, dy = 0, maxLines = 2, shadow = null, stroke = null } = {}) {
  if (!spec || !spec.text) return;
  const { box } = spec;
  const al = align || spec.align || "center";
  const { lines, size } = layoutText(c, fonts, spec.text, box, spec.size, bold, spec.lines ? Math.max(spec.lines, maxLines) : maxLines);
  const lh = size * 1.25;
  const total = lines.length * lh;
  let y0 = vAlign === "top" ? box.top : vAlign === "bottom" ? box.top + box.height - total : box.top + (box.height - total) / 2;
  const x = al === "left" ? box.left : al === "right" ? box.left + box.width : box.left + box.width / 2;
  c.save();
  c.globalAlpha *= alpha;
  c.textAlign = al; c.textBaseline = "middle"; c.fillStyle = color;
  if (shadow) { c.shadowColor = shadow.color; c.shadowBlur = shadow.blur; c.shadowOffsetY = shadow.dy || 0; }
  lines.forEach((l, i) => {
    c.direction = hasArabic(l) ? "rtl" : "ltr";
    setFont(c, fonts, bold, size);
    if (stroke) { c.lineWidth = stroke.w; c.strokeStyle = stroke.color; c.strokeText(l, x, y0 + i * lh + lh / 2 + dy); }
    c.fillText(l, x, y0 + i * lh + lh / 2 + dy);
  });
  c.restore();
}

/* ------------ تجهيز طبقات المنتج (مرة واحدة) ------------ */
export function prepareAssets(plan, assets) {
  const { makeCanvas, product } = assets;
  const p = plan.product;
  const cache = (assets.cache = assets.cache || {});
  const key = `${p.dw}x${p.dh}`;
  if (cache.key === key) return cache;
  cache.key = key;
  const dw = Math.max(2, Math.round(p.dw)), dh = Math.max(2, Math.round(p.dh));
  const lx = plan.env.light.x;

  // 1) المنتج مع إضاءة الحواف وإظلام سفلي خفيف (ملاصقة الأرض)
  const lit = makeCanvas(dw, dh);
  const lc = lit.getContext("2d");
  lc.drawImage(product, 0, 0, dw, dh);
  if (p.mode !== "framed") {
    lc.globalCompositeOperation = "source-atop";
    const g = lc.createLinearGradient(lx < 0.5 ? 0 : dw, 0, lx < 0.5 ? dw * 0.6 : dw * 0.4, 0);
    g.addColorStop(0, "rgba(255,255,255,0.30)"); g.addColorStop(1, "rgba(255,255,255,0)");
    lc.fillStyle = g; lc.fillRect(0, 0, dw, dh);
    const ao = lc.createLinearGradient(0, dh * 0.78, 0, dh);
    ao.addColorStop(0, "rgba(0,0,0,0)"); ao.addColorStop(1, "rgba(0,0,0,0.22)");
    lc.fillStyle = ao; lc.fillRect(0, 0, dw, dh);
    const topL = lc.createLinearGradient(0, 0, 0, dh * 0.3);
    topL.addColorStop(0, "rgba(255,255,255,0.12)"); topL.addColorStop(1, "rgba(255,255,255,0)");
    lc.fillStyle = topL; lc.fillRect(0, 0, dw, dh);
  }
  cache.lit = lit;

  // 2) ظل مسقط ناعم: يُبنى مرة واحدة بتكرار ظلّ المنتج بإزاحات صغيرة (بدون shadowBlur ولا حيل خارج الشاشة — متوافق مع كل المتصفحات)
  if (p.mode !== "framed") {
    const sil = makeCanvas(dw, dh);
    const sc = sil.getContext("2d");
    sc.drawImage(product, 0, 0, dw, dh);
    sc.globalCompositeOperation = "source-in";
    sc.fillStyle = "#000"; sc.fillRect(0, 0, dw, dh);
    const dir = lx < 0.5 ? 1 : -1;
    const m = Math.ceil(plan.W * 0.025), K = 0.15, SK = 0.5;
    const cw = Math.ceil(dw + SK * dh + 2 * m), chh = Math.ceil(K * dh + 2 * m);
    const ox = Math.round(dir > 0 ? m + dw / 2 : m + dw / 2 + SK * dh), oy = Math.round(m + K * dh);
    const shc = makeCanvas(cw, chh), sx = shc.getContext("2d");
    const N = 22, br = m * 0.8;
    sx.globalAlpha = 0.14;
    for (let i = 0; i < N; i++) {
      const ang = i * 2.399963, r = br * Math.sqrt((i + 0.5) / N);
      sx.save();
      sx.translate(ox + Math.cos(ang) * r, oy + Math.sin(ang) * r * 0.6);
      sx.transform(1, 0, -dir * SK, K, 0, 0);
      sx.drawImage(sil, -dw / 2, -dh, dw, dh);
      sx.restore();
    }
    // التلاشي مع البعد عن المنتج
    sx.globalAlpha = 1; sx.globalCompositeOperation = "destination-in";
    const fx0 = dir > 0 ? ox - dw / 2 : ox + dw / 2, fx1 = dir > 0 ? ox + dw / 2 + SK * dh : ox - dw / 2 - SK * dh;
    const fg = sx.createLinearGradient(fx0, 0, fx1, 0);
    fg.addColorStop(0, "rgba(0,0,0,1)"); fg.addColorStop(1, "rgba(0,0,0,0.15)");
    sx.fillStyle = fg; sx.fillRect(0, 0, cw, chh);
    cache.shadow = { canvas: shc, ox, oy };
  }

  // 3) انعكاس متلاشٍ
  if (plan.reflect > 0 && p.mode !== "framed") {
    const rh = Math.round(dh * 0.5);
    const rf = makeCanvas(dw, rh);
    const rc = rf.getContext("2d");
    rc.save(); rc.translate(0, 0); rc.scale(1, -1);
    rc.drawImage(product, 0, -dh, dw, dh);
    rc.restore();
    rc.globalCompositeOperation = "destination-in";
    const gg = rc.createLinearGradient(0, 0, 0, rh);
    gg.addColorStop(0, "rgba(0,0,0,0.5)"); gg.addColorStop(0.6, "rgba(0,0,0,0.12)"); gg.addColorStop(1, "rgba(0,0,0,0)");
    rc.fillStyle = gg; rc.fillRect(0, 0, dw, rh);
    cache.refl = rf;
  }

  // 4) الخلفية الثابتة
  const env = makeCanvas(plan.W, plan.H);
  paintEnv(env.getContext("2d"), plan.W, plan.H, plan.env, plan.P);
  cache.env = env;
  return cache;
}

/* ------------ الخط الزمني والكاميرا (للفيديو) ------------ */
export function cameraAt(plan, t, D, maxZoom = 1.3) {
  const { W, H } = plan;
  const u = clamp(t / D, 0, 1);
  const p = plan.product;
  const pv = { x: p.cx, y: p.baseY - p.dh * 0.5 };
  let z = 1, px = 0, py = 0;
  const close = D >= 10 ? 1.0 : 0.55; // الفيديو الطويل فيه لقطة مقرّبة أقوى
  const peak = 1 + Math.min(maxZoom - 1, 0.1 + 0.2 * close);
  if (u < 0.34) {
    const s = easeInOut(u / 0.34);
    z = lerp(1.2, 1.05, s); py = lerp(-H * 0.025, 0, s);
  } else if (u < 0.7) {
    const s = (u - 0.34) / 0.36;
    z = lerp(1.05, peak, Math.sin(Math.min(1, s) * Math.PI) ** 1.2) + 0.0;
    px = Math.sin(s * Math.PI * 2) * W * 0.018;
  } else {
    const s = easeInOut((u - 0.7) / 0.3);
    z = lerp(1.05, 1.0, s);
  }
  return { z, px, py, pv, u };
}

function applyCam(c, cam, zScale = 1) {
  const z = 1 + (cam.z - 1) * zScale;
  c.translate(cam.pv.x + cam.px * zScale, cam.pv.y + cam.py * zScale);
  c.scale(z, z);
  c.translate(-cam.pv.x, -cam.pv.y);
}

/* ------------ الرسم الرئيسي ------------ */
export function drawScene(c, plan, assets, t = null, D = 5) {
  const { W, H, P, rtl } = plan;
  const still = t == null;
  const fonts = assets.fonts;
  const cache = prepareAssets(plan, assets);
  const p = plan.product;
  const prog = (a, d) => (still ? 1 : clamp((t - a * D) / (d * D), 0, 1));
  const cam = still ? { z: 1, px: 0, py: 0, pv: { x: p.cx, y: p.baseY - p.dh / 2 }, u: 1 } : cameraAt(plan, t, D, assets.maxZoom || 1.3);

  c.save();
  c.clearRect(0, 0, W, H);

  // ===== الطبقة العالمية (تتأثر بالكاميرا) =====
  c.save();
  applyCam(c, cam, 0.55); // الخلفية تتحرك أبطأ = عمق (Parallax)
  c.drawImage(cache.env, 0, 0, W, H);
  paintFx(c, W, H, plan, P, still ? null : t);
  c.restore();

  c.save();
  applyCam(c, cam, 1);
  drawStage(c, plan, P, still ? 1 : prog(0.02, 0.18), still ? 0 : t, fonts);
  drawProductBlock(c, plan, cache, fonts, still ? 1 : prog(0.04, 0.2), still ? 0 : t, D);
  c.restore();

  // ===== الطبقة الأمامية (نصوص وواجهة) — لا تتأثر بالكاميرا =====
  const dim = still ? 1 : 1 - 0.55 * Math.sin(clamp((cam.u - 0.38) / 0.28, 0, 1) * Math.PI) * (D >= 10 ? 1 : 0.4);
  drawUI(c, plan, fonts, still, prog, t, D, dim, assets);

  // انتقال: وميض ضوئي عند حدود المشاهد
  if (!still) {
    for (const b of [0.34, 0.7]) {
      const d = Math.abs(cam.u - b);
      if (d < 0.025) {
        const a = (1 - d / 0.025) * 0.38;
        const g = c.createRadialGradient(p.cx, p.baseY - p.dh * 0.5, 0, p.cx, p.baseY - p.dh * 0.5, Math.max(W, H) * 0.8);
        g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = g; c.fillRect(0, 0, W, H);
      }
    }
    // لمعة تمر على الشاشة قبل لقطة النهاية
    const sp = (cam.u - 0.52) / 0.18;
    if (sp > 0 && sp < 1) {
      const x0 = -W * 0.4 + sp * W * 1.8;
      const g = c.createLinearGradient(x0, 0, x0 + W * 0.28, H * 0.35);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,0.15)"); g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
  }
  c.restore();
}

/* ------------ المسرح: منصة/قرص/دائرة/كلمة عملاقة ------------ */
function drawStage(c, plan, P, appear, t, fonts) {
  const { W, H } = plan;
  c.save();
  c.globalAlpha *= appear;
  if (plan.giant) {
    const g = plan.giant;
    c.save();
    c.font = `700 ${Math.round(g.size)}px ${fonts.bold}`;
    c.textAlign = "center"; c.textBaseline = "middle"; c.direction = hasArabic(g.text) ? "rtl" : "ltr";
    // نحجّم الكلمة لتناسب عرض اللوحة
    let size = g.size;
    c.font = `700 ${Math.round(size)}px ${fonts.bold}`;
    while (c.measureText(g.text).width > g.width && size > 40) { size *= 0.94; c.font = `700 ${Math.round(size)}px ${fonts.bold}`; }
    const drift = t ? Math.sin(t * 0.6) * W * 0.012 : 0;
    c.fillStyle = rgba(P.dark ? "#FFFFFF" : P.accent, g.alpha * 1.4);
    c.fillText(g.text, g.cx + drift, g.cy);
    c.lineWidth = 3; c.strokeStyle = rgba(P.dark ? "#FFFFFF" : P.accent, g.alpha * 2.2);
    c.strokeText(g.text, g.cx + drift, g.cy);
    c.restore();
  }
  if (plan.circle) {
    const k = plan.circle;
    const grd = c.createRadialGradient(k.cx - k.r * 0.2, k.cy - k.r * 0.3, 0, k.cx, k.cy, k.r);
    grd.addColorStop(0, rgba(P.accent2, P.dark ? 0.55 : 0.75)); grd.addColorStop(1, rgba(P.accent, P.dark ? 0.28 : 0.5));
    c.fillStyle = grd; c.beginPath(); c.arc(k.cx, k.cy, k.r, 0, Math.PI * 2); c.fill();
    c.lineWidth = 2.5;
    c.strokeStyle = rgba("#FFFFFF", P.dark ? 0.3 : 0.7);
    c.beginPath(); c.arc(k.cx, k.cy, k.r * 1.09, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = rgba(P.accent2, 0.35); c.lineWidth = 1.5;
    c.beginPath(); c.arc(k.cx, k.cy, k.r * 1.2, 0, Math.PI * 2); c.stroke();
    const a = (t || 0) * 0.5;
    for (let i = 0; i < 3; i++) {
      const ang = a + i * 2.1;
      c.fillStyle = rgba(P.accent2, 0.9);
      c.beginPath(); c.arc(k.cx + Math.cos(ang) * k.r * 1.2, k.cy + Math.sin(ang) * k.r * 1.2, W * 0.008, 0, Math.PI * 2); c.fill();
    }
  }
  if (plan.pod) paintPodium(c, plan.pod, P, plan.env);
  if (plan.disc) paintDisc(c, plan.disc, P, plan.env);
  c.restore();
}

/* ------------ المنتج: ظل + انعكاس + إضاءة ------------ */
function drawProductBlock(c, plan, cache, fonts, pIn, t, D) {
  const { W, H, P } = plan;
  const p = plan.product;
  const lx = plan.env.light.x;
  const dir = lx < 0.5 ? 1 : -1; // الضوء من اليسار ← الظل يميل لليمين
  const rise = (1 - pIn) * H * 0.045;
  const sc = lerp(0.9, 1, pIn);
  const bob = t ? Math.sin(t * 1.6) * H * 0.003 : 0;
  const sway = t ? Math.sin(t * 0.9) * 1.2 : 0;
  c.save();
  c.globalAlpha *= clamp(pIn * 1.4, 0, 1);

  // نقطة التلامس مع السطح
  const bx = p.cx, by = p.baseY + rise;
  const podClip = plan.pod ? { cx: plan.pod.cx, cy: plan.pod.topY, rx: plan.pod.w / 2, ry: plan.pod.w * 0.12 } : null;
  const clipPodium = () => { if (podClip) { c.beginPath(); c.ellipse(podClip.cx, podClip.cy, podClip.rx * 0.98, podClip.ry * 0.96, 0, 0, Math.PI * 2); c.clip(); } };

  if (p.mode !== "framed") {
    // ظل ملامسة (ambient occlusion) تحت المنتج
    c.save(); clipPodium();
    const sw = p.dw * 0.5;
    c.translate(bx, by); c.scale(1, 0.17);
    const ao = c.createRadialGradient(0, 0, 0, 0, 0, sw * 1.05);
    ao.addColorStop(0, "rgba(0,0,0,0.62)"); ao.addColorStop(0.55, "rgba(0,0,0,0.26)"); ao.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = ao; c.beginPath(); c.arc(0, 0, sw * 1.05, 0, Math.PI * 2); c.fill();
    c.restore();

    // ظل مسقط باتجاه الإضاءة (مخزَّن مسبقاً)
    if (cache.shadow && plan.env.ground !== "disc") {
      c.save(); clipPodium();
      c.globalAlpha *= P.dark ? 0.62 : 0.4;
      const sh = cache.shadow;
      c.drawImage(sh.canvas, bx - sh.ox * sc, by - sh.oy * sc, sh.canvas.width * sc, sh.canvas.height * sc);
      c.restore();
    }
    // انعكاس على الأسطح اللامعة
    if (cache.refl) {
      c.save(); clipPodium();
      c.globalAlpha *= plan.reflect * (plan.pod ? 0.8 : 1);
      c.drawImage(cache.refl, bx - (p.dw * sc) / 2, by + 2, p.dw * sc, p.dh * sc * 0.5);
      c.restore();
    }
  } else {
    c.save();
    c.shadowColor = "rgba(0,0,0,0.45)"; c.shadowBlur = W * 0.04; c.shadowOffsetY = W * 0.02;
    c.fillStyle = "#000";
    roundRectPath(c, bx - (p.dw * sc) / 2, by - p.dh * sc + bob, p.dw * sc, p.dh * sc, W * 0.04); c.fill();
    c.restore();
  }

  // المنتج نفسه
  c.save();
  c.translate(bx, by + bob);
  c.rotate(((p.rot || 0) + sway * 0.5) * Math.PI / 180);
  if (p.mode === "framed") {
    c.save(); roundRectPath(c, -(p.dw * sc) / 2, -p.dh * sc, p.dw * sc, p.dh * sc, W * 0.04); c.clip();
    c.drawImage(cache.lit, -(p.dw * sc) / 2, -p.dh * sc, p.dw * sc, p.dh * sc);
    c.restore();
    c.lineWidth = W * 0.006; c.strokeStyle = rgba("#FFFFFF", 0.9);
    roundRectPath(c, -(p.dw * sc) / 2, -p.dh * sc, p.dw * sc, p.dh * sc, W * 0.04); c.stroke();
  } else {
    c.drawImage(cache.lit, -(p.dw * sc) / 2, -p.dh * sc, p.dw * sc, p.dh * sc);
  }
  c.restore();
  c.restore();
}

/* ------------ الواجهة: نصوص، شارات، أزرار، تذييل ------------ */
function pill(c, box, fill, r = null, stroke = null, lw = 2) {
  roundRectPath(c, box.left, box.top, box.width, box.height, r ?? box.height / 2);
  c.fillStyle = fill; c.fill();
  if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.stroke(); }
}

function star24(c, cx, cy, r1, r2, n = 20) {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i * Math.PI) / n, r = i % 2 ? r2 : r1;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (i) c.lineTo(x, y); else c.moveTo(x, y);
  }
  c.closePath();
}

function drawUI(c, plan, fonts, still, prog, t, D, dim, assets) {
  const { W, H, P, rtl } = plan;
  const T = plan.text;
  const shadowT = P.dark ? { color: "rgba(0,0,0,0.45)", blur: W * 0.012, dy: 2 } : null;

  // الشعار + اسم المحل
  if (T.brand) {
    const a = still ? 1 : easeOut(prog(0.04, 0.1));
    c.save(); c.globalAlpha *= a;
    drawText(c, fonts, { ...T.brand, align: "center" }, P.ink, { bold: true, maxLines: 1 });
    if (assets.logo) {
      setFont(c, fonts, true, T.brand.size);
      c.direction = hasArabic(T.brand.text) ? "rtl" : "ltr";
      const tw = Math.min(T.brand.box.width, c.measureText(T.brand.text).width);
      const d = Math.round(W * 0.062);
      const lx = rtl ? T.brand.box.left + T.brand.box.width / 2 + tw / 2 + W * 0.015 : T.brand.box.left + T.brand.box.width / 2 - tw / 2 - W * 0.015 - d;
      const ly = T.brand.box.top + T.brand.box.height / 2 - d / 2;
      c.save(); c.beginPath(); c.arc(lx + d / 2, ly + d / 2, d / 2, 0, Math.PI * 2); c.clip();
      c.drawImage(assets.logo, lx, ly, d, d); c.restore();
      c.lineWidth = 2; c.strokeStyle = rgba(P.accent2, 0.9); c.beginPath(); c.arc(lx + d / 2, ly + d / 2, d / 2, 0, Math.PI * 2); c.stroke();
    }
    c.restore();
  }

  // طبقة تهدئة خلف العنوان فوق الخلفيات المحبّبة (خشب/رخام/معدن/زجاج) لضمان القراءة
  if (T.title && ["wood", "marble", "metal", "glass", "tech"].includes(plan.env.type) && (T.title.box.top + T.title.box.height / 2) > (plan.env.horizon ?? H) * 0.92) {
    const e0 = still ? 1 : easeOut(prog(0.1, 0.16));
    const bs = [T.title.box, T.sub?.box].filter(Boolean);
    const L = Math.min(...bs.map((b) => b.left)) - W * 0.03, Tt = Math.min(...bs.map((b) => b.top)) - W * 0.012;
    const Rr = Math.max(...bs.map((b) => b.left + b.width)) + W * 0.03, Bb = Math.max(...bs.map((b) => b.top + b.height)) + W * 0.012;
    c.save(); c.globalAlpha *= e0 * dim;
    const sc = mix(P.bg[0], P.bg[1], 0.5);
    c.shadowColor = rgba(sc, 0.5); c.shadowBlur = W * 0.04;
    c.fillStyle = rgba(sc, 0.5);
    roundRectPath(c, L, Tt, Rr - L, Bb - Tt, W * 0.03); c.fill();
    c.restore();
  }

  // العنوان (كل سطر ينزلق ويظهر)
  if (T.title) {
    const e = still ? 1 : easeOut(prog(0.14, 0.16));
    drawText(c, fonts, T.title, P.ink, { bold: true, maxLines: 2, alpha: e * dim, dy: (1 - e) * W * 0.04, shadow: shadowT });
  }
  if (T.sub) {
    const e = still ? 1 : easeOut(prog(0.24, 0.14));
    drawText(c, fonts, T.sub, P.sub, { bold: false, maxLines: 3, alpha: e * dim, dy: (1 - e) * W * 0.03, vAlign: "top" });
  }

  // الميزات
  const feats = T.features || [];
  feats.forEach((f, i) => {
    const e = still ? 1 : easeBack(prog(0.4 + i * 0.05, 0.08));
    if (e <= 0) return;
    c.save();
    const cx = f.box.left + f.box.width / 2, cy = f.box.top + f.box.height / 2;
    c.translate(cx, cy); c.scale(e, e); c.translate(-cx, -cy);
    pill(c, f.box, rgba(P.dark ? "#FFFFFF" : P.accent, P.dark ? 0.12 : 0.14), null, rgba(P.accent2, 0.85), 1.6);
    c.fillStyle = P.accent2; c.beginPath();
    const dx = rtl ? f.box.left + f.box.width - f.box.height * 0.42 : f.box.left + f.box.height * 0.42;
    c.arc(dx, cy, f.box.height * 0.11, 0, Math.PI * 2); c.fill();
    const inner = { ...f, box: { left: f.box.left + f.box.height * 0.75, top: f.box.top, width: f.box.width - f.box.height * 1.25, height: f.box.height } };
    drawText(c, fonts, inner, P.ink, { bold: true, maxLines: 1, align: "center" });
    c.restore();
  });
  (T.featuresList || []).forEach((f, i) => {
    const e = still ? 1 : easeOut(prog(0.4 + i * 0.05, 0.1));
    if (e <= 0) return;
    const dotX = rtl ? f.box.left + f.box.width - f.size * 0.4 : f.box.left + f.size * 0.4;
    c.save(); c.globalAlpha *= e;
    c.fillStyle = P.accent2; c.beginPath(); c.arc(dotX, f.box.top + f.box.height / 2, f.size * 0.2, 0, Math.PI * 2); c.fill();
    const inner = { ...f, box: { left: f.box.left + (rtl ? 0 : f.size), top: f.box.top, width: f.box.width - f.size, height: f.box.height } };
    drawText(c, fonts, inner, P.ink, { bold: true, maxLines: 1 });
    c.restore();
  });

  // شارة الخصم (نجمة مسننة)
  if (T.discount) {
    const e = still ? 1 : easeBack(prog(0.6, 0.1));
    if (e > 0) {
      const b = T.discount.box, cx = b.left + b.width / 2, cy = b.top + b.height / 2;
      c.save(); c.translate(cx, cy); c.rotate(-0.14); c.scale(e, e);
      star24(c, 0, 0, b.width / 2, b.width * 0.43);
      const g = c.createLinearGradient(0, -b.width / 2, 0, b.width / 2); g.addColorStop(0, "#FF5A4E"); g.addColorStop(1, "#C62828");
      c.fillStyle = g; c.shadowColor = "rgba(0,0,0,0.35)"; c.shadowBlur = W * 0.015; c.shadowOffsetY = W * 0.006; c.fill();
      c.shadowColor = "transparent";
      drawText(c, fonts, { text: T.discount.text, size: W * 0.036, box: { left: -b.width * 0.36, top: -b.width * 0.36, width: b.width * 0.72, height: b.width * 0.72 }, align: "center" }, "#FFFFFF", { bold: true, maxLines: 2 });
      c.restore();
    }
  }

  // السعر والزر
  if (T.price) {
    const e = still ? 1 : easeBack(prog(0.72, 0.1));
    if (e > 0) {
      const b = T.price.box;
      c.save(); c.translate(b.left + b.width / 2, b.top + b.height / 2); c.scale(e, e); c.translate(-(b.left + b.width / 2), -(b.top + b.height / 2));
      const g = c.createLinearGradient(b.left, b.top, b.left, b.top + b.height); g.addColorStop(0, mix(P.accent, "#FFFFFF", 0.18)); g.addColorStop(1, P.accent);
      c.shadowColor = rgba(P.accent, 0.5); c.shadowBlur = W * 0.02; c.shadowOffsetY = W * 0.008;
      pill(c, b, g); c.shadowColor = "transparent";
      drawText(c, fonts, { text: T.price.text, size: W * 0.045, box: b, align: "center" }, "#FFFFFF", { bold: true, maxLines: 1 });
      c.restore();
    }
  }
  if (T.cta) {
    const e = still ? 1 : easeBack(prog(0.78, 0.1));
    if (e > 0) {
      const b = T.cta.box, pulse = still ? 1 : 1 + 0.025 * Math.sin(Math.max(0, t - 0.78 * D) * 5);
      c.save(); c.translate(b.left + b.width / 2, b.top + b.height / 2); c.scale(e * pulse, e * pulse); c.translate(-(b.left + b.width / 2), -(b.top + b.height / 2));
      c.shadowColor = "rgba(0,0,0,0.3)"; c.shadowBlur = W * 0.02; c.shadowOffsetY = W * 0.007;
      pill(c, b, P.btnBg); c.shadowColor = "transparent";
      drawText(c, fonts, { text: T.cta.text, size: W * 0.042, box: b, align: "center" }, P.btnText, { bold: true, maxLines: 1 });
      c.restore();
    }
  }

  // التذييل (بيانات التواصل) — يظهر فقط عند وجود بيانات
  if (plan.footer && plan.footer.rows) {
    const e = still ? 1 : easeOut(prog(0.82, 0.12));
    const f = plan.footer;
    c.save(); c.globalAlpha *= e; c.translate(0, (1 - e) * f.height);
    c.fillStyle = rgba(P.dark ? "#000000" : P.ink, P.dark ? 0.32 : 0.09); c.fillRect(0, f.top, W, f.height);
    c.fillStyle = P.accent; c.fillRect(0, f.top, W, Math.max(3, W * 0.005));
    const { first, second } = f.rows;
    const fsz = W * (H > W * 1.1 ? 0.036 : 0.034), colW = W * 0.45;
    const col = (rows, x, al) => rows.slice(0, 2).forEach((txt, i) => {
      const top = f.top + f.height * (rows.length > 1 ? 0.1 + i * 0.42 : 0.32);
      drawText(c, fonts, { text: txt, size: fsz, box: { left: x, top, width: colW, height: f.height * 0.36 }, align: al }, P.ink, { bold: true, maxLines: 1 });
    });
    col(first, rtl ? W * 0.95 - colW : W * 0.05, rtl ? "right" : "left");
    col(second, rtl ? W * 0.05 : W * 0.95 - colW, rtl ? "left" : "right");
    c.restore();
  }
}

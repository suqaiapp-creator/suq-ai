
import { clamp, lerp, easeOut, easeInOut, easeBack, rgba, mix } from "./util";
import { classifyDiscount } from "./discount";
import { paintSet, makeGrain, paintPedestal, pedestalTopPath, paintDust, roundRectPath } from "./studio";

/*
 * رسم المشهد الإعلاني (صورة أو إطار فيديو) من «الخطة» التي أنتجها المدير الإبداعي.
 * نفس الكود يعمل في السيرفر (@napi-rs/canvas) وفي المتصفح (Canvas) — فالصورة والفيديو متطابقان.
 * t = null → الإطار النهائي الكامل (للصورة). t بالثواني → إطار فيديو، مع D = مدة الفيديو.
 * الفلسفة: محاكاة ستوديو تصوير — إضاءة رئيسية + إضاءة حواف + ظل تلامس + ظل مسقط + انعكاس + عمق ميدان + حبيبات فيلم.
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

/* يقصّ السطر بنقاط «…» إذا بقي أعرض من الصندوق، بدل أن يخرج النص خارج حدوده ويُغطّى */
function ellipsizeLine(c, line, maxW) {
  if (c.measureText(line).width <= maxW * 1.01) return line;
  let t = String(line);
  while (t.length > 1 && c.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

function layoutText(c, fonts, text, box, size, bold, maxLines) {
  let s = size;
  for (let i = 0; i < 40; i++) {
    setFont(c, fonts, bold, s);
    c.direction = hasArabic(text) ? "rtl" : "ltr";
    const lines = wrapLines(c, text, box.width, maxLines);
    const fits = lines.every((l) => c.measureText(l).width <= box.width * 1.01) && lines.length * s * 1.25 <= box.height * 1.08;
    if (fits) return { lines, size: s };
    if (s <= size * 0.62) {
      return { lines: lines.map((l) => ellipsizeLine(c, l, box.width)), size: s };
    }
    s -= Math.max(1, size * 0.04);
  }
  setFont(c, fonts, bold, s);
  return { lines: wrapLines(c, text, box.width, maxLines).map((l) => ellipsizeLine(c, l, box.width)), size: s };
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
  const p = plan.product, set = plan.set;
  const cache = (assets.cache = assets.cache || {});
  const key = `${p.dw}x${p.dh}|${plan.seed}|${set.kind}${set.material}`;
  if (cache.key === key) return cache;
  Object.keys(cache).forEach((k) => delete cache[k]);
  cache.key = key;
  const dw = Math.max(2, Math.round(p.dw)), dh = Math.max(2, Math.round(p.dh));
  const kx = set.light.x, dir = kx < 0.5 ? 1 : -1; // الضوء من اليسار ← الظل يميل لليمين
  const framed = p.mode === "framed";
  const keyCol = set.keyColor || "#FFFFFF";

  // 1) المنتج بإضاءة واقعية: ضوء رئيسي + حجم + ظل سفلي + ارتداد لون الأرضية + إضاءة حواف
  const lit = makeCanvas(dw, dh), lc = lit.getContext("2d");
  lc.drawImage(product, 0, 0, dw, dh);
  if (!framed) {
    lc.globalCompositeOperation = "source-atop";
    const key = lc.createLinearGradient(kx < 0.5 ? 0 : dw, 0, kx < 0.5 ? dw : 0, 0);
    key.addColorStop(0, "rgba(255,255,255,0.20)"); key.addColorStop(0.5, "rgba(255,255,255,0.03)"); key.addColorStop(1, "rgba(0,0,0,0.20)");
    lc.fillStyle = key; lc.fillRect(0, 0, dw, dh);
    const top = lc.createLinearGradient(0, 0, 0, dh * 0.3);
    top.addColorStop(0, "rgba(255,255,255,0.10)"); top.addColorStop(1, "rgba(255,255,255,0)");
    lc.fillStyle = top; lc.fillRect(0, 0, dw, dh);
    const ao = lc.createLinearGradient(0, dh * 0.7, 0, dh);
    ao.addColorStop(0, "rgba(0,0,0,0)"); ao.addColorStop(1, "rgba(0,0,0,0.26)");
    lc.fillStyle = ao; lc.fillRect(0, 0, dw, dh);
    const bounce = lc.createLinearGradient(0, dh * 0.78, 0, dh);
    const bc = set.floor ? set.floor[0] : "#888888";
    bounce.addColorStop(0, rgba(bc, 0)); bounce.addColorStop(1, rgba(bc, 0.2));
    lc.fillStyle = bounce; lc.fillRect(0, 0, dw, dh);
    lc.globalCompositeOperation = "source-over";
    // إضاءة الحواف: هلال ضوء على الحافة المواجهة للضوء الرئيسي (+ حافة باردة معاكسة في الإضاءة المنخفضة)
    const rimW = Math.max(2, dw * 0.011);
    const rim = (sx, color, alpha) => {
      const r = makeCanvas(dw, dh), rc = r.getContext("2d");
      rc.drawImage(product, 0, 0, dw, dh);
      rc.globalCompositeOperation = "destination-out";
      rc.drawImage(product, sx * rimW, rimW * 0.35, dw, dh);
      rc.globalCompositeOperation = "source-in";
      rc.fillStyle = color; rc.fillRect(0, 0, dw, dh);
      lc.save(); lc.globalAlpha = alpha; lc.drawImage(r, 0, 0); lc.globalAlpha = alpha * 0.6; lc.drawImage(r, -sx * 0.8, 0); lc.restore();
    };
    rim(dir, keyCol, set.dark ? 0.62 : 0.5);
    if (set.dark) rim(-dir, mix(set.accent || "#8899ff", "#FFFFFF", 0.3), 0.4);
  }
  cache.lit = lit;

  if (!framed) {
    // 2) ظل مسقط ناعم (بنصف الدقة: الظل ناعم أصلاً، وهذا يخفّض الذاكرة للنصف)
    const SS = 0.5, sdw = Math.max(2, Math.round(dw * SS)), sdh = Math.max(2, Math.round(dh * SS));
    const sil = makeCanvas(sdw, sdh), sc = sil.getContext("2d");
    sc.drawImage(product, 0, 0, sdw, sdh);
    sc.globalCompositeOperation = "source-in"; sc.fillStyle = "#000"; sc.fillRect(0, 0, sdw, sdh);
    const m = Math.ceil(plan.W * 0.03 * SS), K = 0.16, SK = 0.55;
    const cw = Math.ceil(sdw + SK * sdh + 2 * m), chh = Math.ceil(K * sdh + 2 * m);
    const ox = Math.round(dir > 0 ? m + sdw / 2 : m + sdw / 2 + SK * sdh), oy = Math.round(m + K * sdh);
    const shc = makeCanvas(cw, chh), sx = shc.getContext("2d");
    const N = 14, br = m * 0.85;
    sx.globalAlpha = 0.22;
    for (let i = 0; i < N; i++) {
      const ang = i * 2.399963, r = br * Math.sqrt((i + 0.5) / N);
      sx.save(); sx.translate(ox + Math.cos(ang) * r, oy + Math.sin(ang) * r * 0.6); sx.transform(1, 0, -dir * SK, K, 0, 0);
      sx.drawImage(sil, -sdw / 2, -sdh); sx.restore();
    }
    sx.globalAlpha = 1; sx.globalCompositeOperation = "destination-in";
    const fx0 = dir > 0 ? ox - sdw / 2 : ox + sdw / 2, fx1 = dir > 0 ? ox + sdw / 2 + SK * sdh : ox - sdw / 2 - SK * sdh;
    const fg = sx.createLinearGradient(fx0, 0, fx1, 0);
    fg.addColorStop(0, "rgba(0,0,0,1)"); fg.addColorStop(1, "rgba(0,0,0,0.12)");
    sx.fillStyle = fg; sx.fillRect(0, 0, cw, chh);
    cache.shadow = { canvas: shc, ox, oy, s: SS };

    // 3) انعكاس على الأسطح اللامعة (يتلاشى مع المسافة، مع نعومة خفيفة)
    if (plan.reflect > 0) {
      const rh = Math.round(dh * 0.55);
      const rf = makeCanvas(dw, rh), rc = rf.getContext("2d");
      rc.save(); rc.scale(1, -1); rc.drawImage(product, 0, -dh, dw, dh); rc.restore();
      rc.globalCompositeOperation = "destination-in";
      const gg = rc.createLinearGradient(0, 0, 0, rh);
      gg.addColorStop(0, "rgba(0,0,0,0.9)"); gg.addColorStop(0.35, "rgba(0,0,0,0.35)"); gg.addColorStop(1, "rgba(0,0,0,0)");
      rc.fillStyle = gg; rc.fillRect(0, 0, dw, rh);
      const soft = makeCanvas(Math.max(2, dw >> 1), Math.max(2, rh >> 1)); soft.getContext("2d").drawImage(rf, 0, 0, soft.width, soft.height);
      cache.refl = soft;
    }
    cache.glint = makeCanvas(dw, dh);
  }

  // 4) المشهد الثابت (خلفية + أرضية + إضاءة) + نسخة خارج التركيز لعمق الميدان
  const env = makeCanvas(plan.W, plan.H);
  paintSet(env.getContext("2d"), plan.W, plan.H, set, plan.P, makeCanvas, { cx: plan.focus?.cx ?? p.cx, baseY: plan.focus?.baseY ?? p.baseY });
  cache.env = env;
  const s4 = makeCanvas(Math.max(8, plan.W >> 2), Math.max(8, plan.H >> 2)); s4.getContext("2d").drawImage(env, 0, 0, s4.width, s4.height);
  const s8 = makeCanvas(Math.max(8, plan.W >> 3), Math.max(8, plan.H >> 3)); s8.getContext("2d").drawImage(s4, 0, 0, s8.width, s8.height);
  cache.envBlur = s8;
  cache.grain = makeGrain(makeCanvas, plan.seed);
  return cache;
}

/* ------------ الخط الزمني: لقطات متعددة وانتقالات ------------ */
const SHOTS = {
  reveal:   { cam: { z: [1.24, 1.06], x: [0, 0], y: [-0.03, 0], r: [0, 0], f: 0.5 }, blur: [0.0, 0.0], head: 1, feats: 0, buy: 0, lights: true, light: [-1.2, 0.2] },
  detail:   { cam: { z: [1.1, "max"], x: [-0.02, 0.03], y: [0, 0], r: [0, 0], f: 0.62 }, blur: [0.3, 0.85], head: 0.1, feats: 0.1, buy: 0, light: [0.4, 1.0] },
  orbit:    { cam: { z: [1.2, 1.12], x: [-0.075, 0.075], y: [0.01, -0.01], r: [-1.3, 1.3], f: 0.5, yaw: [-12, 12] }, blur: [0.45, 0.45], head: 1, feats: 0, buy: 0, light: [1.0, -0.6] },
  macro:    { cam: { z: [1.35, "max"], x: [0.02, -0.02], y: [0.03, 0.0], r: [0.8, -0.4], f: 0.86, yaw: [4, -3] }, blur: [0.55, 0.9], head: 0.1, feats: 0.1, buy: 0, light: [-0.8, 0.9], look: { exp: 1.08, tint: [1.05, 1.0, 0.94] } },
  detail2:  { cam: { z: [1.02, "max"], x: [0.03, -0.03], y: [0.02, 0.0], r: [0.6, -0.6], f: 0.28 }, blur: [0.2, 0.8], head: 0.1, feats: 0.1, buy: 0, light: [0.9, -0.9] },
  sweep:    { cam: { z: [1.14, 1.14], x: [-0.06, 0.06], y: [0, 0], r: [0, 0], f: 0.5, yaw: [17, -17] }, blur: [0.3, 0.3], head: 1, feats: 0, buy: 0, light: [-1.6, 1.6], look: { exp: 0.96, tint: [0.94, 1.0, 1.08] } },
  features: { cam: { z: [1.12, 1.03], x: [0.03, 0], y: [0, 0], r: [0, 0], f: 0.5, yaw: [3, 0] }, blur: [0.3, 0.0], head: 1, feats: 1, buy: 0, light: [0.6, 0.3] },
  pull:     { cam: { z: [1.38, 1.0], x: [0.04, 0], y: [0.07, 0], r: [-0.7, 0], f: 0.5, yaw: [-5, 0] }, blur: [0.5, 0.0], head: 1, feats: 1, buy: 0, light: [0.3, 0.0] },
  hero:     { cam: { z: [1.08, 1.0], x: [0, 0], y: [0, 0], r: [0, 0], f: 0.5 }, blur: [0, 0], head: 1, feats: 1, buy: 1, glint: true, light: [0.0, 0.2] },
  end:      { cam: { z: [1.0, 1.025], x: [0, 0], y: [0, 0], r: [0, 0], f: 0.5 }, blur: [0, 0], head: 1, feats: 1, buy: 1, light: [0.2, 0.0] },
};
const SEQ = {
  5: [["reveal", 1.5], ["detail", 1.35], ["hero", 1.15], ["end", 1.0]],
  10: [["reveal", 1.4], ["detail", 1.3], ["orbit", 1.4], ["features", 1.2], ["hero", 1.3], ["end", 1.3]],
  15: [["reveal", 1.2], ["macro", 1.2], ["orbit", 1.3], ["sweep", 1.2], ["features", 1.1], ["pull", 1.1], ["hero", 1.2], ["end", 1.2]],
};
const TRANS = ["flash", "whip", "zoom", "wipe", "whip", "flash", "zoom"];

/* أدوار مشاهد الحملة: لكل مشهد هدف تسويقي مختلف (تعريف، تفاصيل الجودة، المزايا، العرض والشراء) */
const ROLE_SEQ = {
  intro:    [["reveal", 1.6], ["orbit", 1.5], ["sweep", 1.3]],
  detail:   [["detail", 1.3], ["macro", 1.3], ["detail2", 1.2], ["features", 1.0]],
  features: [["features", 1.4], ["pull", 1.3], ["sweep", 1.2], ["features", 1.0]],
  offer:    [["sweep", 1.0], ["hero", 2.4], ["end", 1.8]],
};
export function shotsFor(D, role = null) {
  const seq = ROLE_SEQ[role] || SEQ[D >= 12 ? 15 : D >= 7 ? 10 : 5];
  const total = seq.reduce((a, [, w]) => a + w, 0);
  let t0 = 0;
  return seq.map(([id, w], i) => { const len = (w / total) * D; const s = { id, ...SHOTS[id], start: t0, len, end: t0 + len, trans: i ? TRANS[(i - 1) % TRANS.length] : null }; t0 += len; return s; });
}

export function currentShot(shots, t) { for (let i = shots.length - 1; i >= 0; i--) if (t >= shots[i].start) return shots[i]; return shots[0]; }

export function camAt(plan, shots, t, maxZoom) {
  const s = currentShot(shots, t);
  const u = easeInOut(clamp((t - s.start) / s.len, 0, 1));
  const zz = (v) => (v === "max" ? clamp(maxZoom, 1.22, 1.7) : v);
  const { W, H } = plan, p = plan.product;
  const c = s.cam;
  return {
    yaw: lerp(c.yaw?.[0] || 0, c.yaw?.[1] || 0, u) * Math.PI / 180, light: lerp(s.light?.[0] || 0, s.light?.[1] || 0, u),
    z: lerp(zz(c.z[0]), zz(c.z[1]), u), px: lerp(c.x[0], c.x[1], u) * W, py: lerp(c.y[0], c.y[1], u) * H, rot: lerp(c.r[0], c.r[1], u) * Math.PI / 180,
    pv: { x: p.cx, y: p.baseY - p.dh * c.f }, shot: s, u, blur: lerp(s.blur[0], s.blur[1], u),
  };
}

function applyCam(c, cam, zScale = 1) {
  const z = 1 + (cam.z - 1) * zScale;
  c.translate(cam.pv.x + cam.px * zScale, cam.pv.y + cam.py * zScale);
  c.rotate(cam.rot * zScale); c.scale(z, z);
  c.translate(-cam.pv.x, -cam.pv.y);
}

/* حالة ظهور واجهة المستخدم عبر اللقطات: p = تقدم الظهور (0..1) و v = الرؤية (تخفت أثناء اللقطات المقرّبة) */
export function uiState(shots, t) {
  const S = (g) => { const f = shots.find((s) => s[g] >= 1); return f ? f.start + (g === "head" ? f.len * 0.12 : g === "buy" ? f.len * 0.05 : 0.05) : 1e9; };
  const vis = (g) => {
    const i = shots.indexOf(currentShot(shots, t)); const s = shots[i];
    const k = clamp((t - s.start) / 0.35, 0, 1);
    const prev = i ? shots[i - 1][g] : s[g];
    return lerp(Math.min(1, prev), Math.min(1, s[g]), easeInOut(k));
  };
  const mk = (g, dur) => ({ p: clamp((t - S(g)) / dur, 0, 1), v: vis(g) });
  return { head: mk("head", 0.7), feats: mk("feats", 0.7), buy: mk("buy", 0.8) };
}

/* ------------ الرسم الرئيسي ------------ */
export function drawScene(c, plan, assets, t = null, D = 5) {
  const still = t == null;
  if (still) return renderFrame(c, plan, assets, null, D, null);
  const shots = shotsFor(D, plan.role);
  // انتقال بين اللقطات حول حدودها
  const half = D >= 10 ? 0.19 : 0.15;
  let tr = null;
  for (let i = 1; i < shots.length; i++) { const d = t - shots[i].start; if (Math.abs(d) < half) { tr = { type: shots[i].trans, ph: d / half, k: 1 - Math.abs(d) / half }; break; } }
  if (tr && tr.type === "whip") {
    const cache = prepareAssets(plan, assets);
    if (!cache.tmp) cache.tmp = assets.makeCanvas(plan.W, plan.H);
    const tc = cache.tmp.getContext("2d");
    tc.setTransform(1, 0, 0, 1, 0, 0);
    renderFrame(tc, plan, assets, t, D, tr);
    const mag = tr.k * tr.k, off = (tr.ph < 0 ? -1 : 1) * plan.W * 0.17 * mag;
    c.save();
    c.clearRect(0, 0, plan.W, plan.H);
    for (const [f, a] of [[1, 0.62], [0.45, 0.3]]) { c.globalAlpha = a; c.drawImage(cache.tmp, off * f, 0); }
    c.globalAlpha = 1; c.restore();
    return;
  }
  renderFrame(c, plan, assets, t, D, tr);
}

function renderFrame(c, plan, assets, t, D, tr) {
  const { W, H, P } = plan;
  const still = t == null;
  const fonts = assets.fonts;
  const cache = prepareAssets(plan, assets);
  const p = plan.product;
  const shots = still ? null : shotsFor(D, plan.role);
  const cam = still ? { z: 1, px: 0, py: 0, rot: 0, pv: { x: p.cx, y: p.baseY - p.dh / 2 }, shot: null, u: 1, blur: 0 } : camAt(plan, shots, t, assets.maxZoom || 1.3);
  if (tr && tr.type === "zoom") cam.z *= 1 + 0.32 * tr.k * tr.k;
  const G = still ? { head: { p: 1, v: 1 }, feats: { p: 1, v: 1 }, buy: { p: 1, v: 1 } } : uiState(shots, t);

  c.save();
  c.clearRect(0, 0, W, H);

  // ===== الطبقة الخلفية (parallax أبطأ) =====
  c.save();
  applyCam(c, cam, 0.5);
  c.drawImage(cache.env, -W * 0.02, -H * 0.02, W * 1.04, H * 1.04);
  if (cam.blur > 0.01) { c.globalAlpha = clamp(cam.blur, 0, 1); c.imageSmoothingEnabled = true; c.drawImage(cache.envBlur, -W * 0.02, -H * 0.02, W * 1.04, H * 1.04); c.globalAlpha = 1; }
  if (plan.set.kind === "lowkey") paintDust(c, W, H, plan.set, still ? 3 : t);
  c.restore();
  paintBackdropLight(c, plan);

  // ===== عالم المنتج =====
  c.save();
  applyCam(c, cam, 1);
  if (plan.text.title?.behind && G.head.v > 0.02) drawTitleBehind(c, plan, fonts, G.head);
  if (plan.ped) { c.globalAlpha *= 1; paintPedestal(c, plan.ped, plan.set, plan.set.light.x); }
  const glintU = !still && cam.shot?.glint ? clamp((t - cam.shot.start) / (cam.shot.len * 0.9), 0, 1) : -1;
  drawProductBlock(c, plan, cache, glintU);
  c.restore();

  // ===== الإضاءة السينمائية للّقطة الأولى (تشغيل الأضواء) =====
  if (!still && cam.shot?.lights) {
    const a = (1 - easeOut(clamp((t - cam.shot.start) / (cam.shot.len * 0.85), 0, 1))) * 0.92;
    if (a > 0.01) {
      const cx = p.cx, cy = p.baseY - p.dh * 0.5, r = Math.max(W, H) * (0.18 + 0.9 * (1 - a));
      const g = c.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
      g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${a.toFixed(3)})`);
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
  }

  // ===== الطبقة الأمامية (نصوص وواجهة) — لا تتأثر بالكاميرا =====
  drawUI(c, plan, fonts, G, t, D, assets, still);

  // ===== انتقالات =====
  if (tr) {
    if (tr.type === "flash" || tr.type === "zoom") { c.fillStyle = `rgba(255,255,255,${(Math.pow(tr.k, 1.6) * (tr.type === "flash" ? 0.95 : 0.55)).toFixed(3)})`; c.fillRect(0, 0, W, H); }
    else if (tr.type === "wipe") {
      const x0 = -W * 0.35 + ((tr.ph + 1) / 2) * W * 1.7;
      const g = c.createLinearGradient(x0, 0, x0 + W * 0.45, H * 0.3);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, `rgba(255,255,255,${(0.75 * tr.k + 0.15).toFixed(3)})`); g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
  }

  // ===== حبيبات فيلم خفيفة (تتحرك في الفيديو) =====
  if (cache.grain) {
    const ox = still ? 37 : Math.floor((t * 60) % 7) * 41 + 13, oy = still ? 91 : Math.floor((t * 60) % 5) * 53 + 7;
    c.save(); c.globalAlpha = still ? (plan.set.dark ? 0.3 : 0.22) : 0.14;
    c.translate(-ox, -oy);
    const pat = c.createPattern(cache.grain, "repeat");
    if (pat) { c.fillStyle = pat; c.fillRect(0, 0, W + ox, H + oy); }
    c.restore();
  }
  c.restore();
}

/* ------------ المنتج: ظل تلامس + ظل مسقط + انعكاس + لمعة ------------ */
/* طبقات إضاءة خلف المنتج: هالة لونية، مخروط ضوء علوي، تعتيم أطراف (Vignette) — تعطي عمقاً بدل خلفية مسطحة */
function paintBackdropLight(c, plan) {
  const { W, H, P } = plan, p = plan.product, dark = plan.set.dark;
  const cx = p.cx, cy = p.baseY - p.dh * 0.55, r = Math.max(p.dw, p.dh) * 1.15;
  c.save();
  c.globalCompositeOperation = dark ? "lighter" : "source-over";
  const halo = c.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
  halo.addColorStop(0, rgba(dark ? P.accent : "#FFFFFF", dark ? 0.34 : 0.75)); halo.addColorStop(0.5, rgba(dark ? P.accent : "#FFFFFF", dark ? 0.1 : 0.3)); halo.addColorStop(1, rgba(dark ? P.accent : "#FFFFFF", 0));
  c.fillStyle = halo; c.fillRect(0, 0, W, H);
  // مخروط ضوء من الأعلى
  const top = Math.max(0, p.baseY - p.dh * 1.5), cone = c.createLinearGradient(0, top, 0, p.baseY);
  cone.addColorStop(0, rgba("#FFFFFF", dark ? 0.1 : 0.22)); cone.addColorStop(1, rgba("#FFFFFF", 0));
  c.fillStyle = cone; c.beginPath(); c.moveTo(cx - p.dw * 0.18, top); c.lineTo(cx + p.dw * 0.18, top); c.lineTo(cx + p.dw * 0.75, p.baseY); c.lineTo(cx - p.dw * 0.75, p.baseY); c.closePath(); c.fill();
  c.globalCompositeOperation = "source-over";
  const vg = c.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H * 0.5, Math.max(W, H) * 0.78);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, `rgba(0,0,0,${dark ? 0.5 : 0.16})`);
  c.fillStyle = vg; c.fillRect(0, 0, W, H);
  c.restore();
}

function drawProductBlock(c, plan, cache, glintU) {
  const { W, P } = plan;
  const p = plan.product, set = plan.set;
  const dir = set.light.x < 0.5 ? 1 : -1;
  const bx = p.cx, by = p.baseY;
  const clipTop = () => { if (plan.ped) pedestalTopPath(c, plan.ped); else return false; c.clip(); return true; };

  if (p.mode !== "framed") {
    const baseW = Math.max(0.28, Math.min(1, plan.base?.w ?? 0.6)) * p.dw;
    const bcx = bx + (plan.base?.cx ?? 0) * p.dw;
    // 1) ظل التلامس: مظلم ومحكم تحت قاعدة المنتج الفعلية + هالة أوسع ناعمة (AO)
    c.save(); if (plan.ped) clipTop();
    for (const [rx, ry, a, soft] of [[baseW * 0.62, Math.max(4, baseW * 0.075), set.dark ? 0.92 : 0.8, 0.55], [baseW * 0.95, Math.max(8, baseW * 0.17), set.dark ? 0.55 : 0.4, 0.9], [baseW * 1.5, Math.max(14, baseW * 0.3), set.dark ? 0.28 : 0.2, 1]]) {
      c.save(); c.translate(bcx, by + 1); c.scale(1, ry / rx);
      const g = c.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
      g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(soft, `rgba(0,0,0,${a * 0.32})`); g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx, 0, Math.PI * 2); c.fill(); c.restore();
    }
    c.restore();
    // 2) ظل مسقط باتجاه الضوء
    if (cache.shadow) {
      c.save(); if (plan.ped) clipTop();
      c.globalAlpha *= set.dark ? 0.7 : 0.5;
      const sh = cache.shadow; c.translate(bcx, by); c.scale(1 / sh.s, 1 / sh.s); c.drawImage(sh.canvas, -sh.ox, -sh.oy);
      c.restore();
    }
    // 3) انعكاس
    if (cache.refl) {
      c.save(); if (plan.ped) clipTop();
      c.globalAlpha *= plan.reflect * (plan.ped ? 0.7 : 1);
      c.drawImage(cache.refl, bx - p.dw / 2, by + 1, p.dw, cache.refl.height * 2);
      c.restore();
    }
  } else {
    c.save();
    c.shadowColor = "rgba(0,0,0,0.45)"; c.shadowBlur = W * 0.04; c.shadowOffsetY = W * 0.02;
    c.fillStyle = "#000"; roundRectPath(c, bx - p.dw / 2, by - p.dh, p.dw, p.dh, W * 0.04); c.fill();
    c.restore();
  }

  // المنتج نفسه
  c.save();
  c.translate(bx, by);
  if (p.mode === "framed") {
    c.save(); roundRectPath(c, -p.dw / 2, -p.dh, p.dw, p.dh, W * 0.04); c.clip(); c.drawImage(cache.lit, -p.dw / 2, -p.dh, p.dw, p.dh); c.restore();
    c.lineWidth = W * 0.006; c.strokeStyle = rgba("#FFFFFF", 0.9); roundRectPath(c, -p.dw / 2, -p.dh, p.dw, p.dh, W * 0.04); c.stroke();
  } else {
    c.drawImage(cache.lit, -p.dw / 2, -p.dh, p.dw, p.dh);
    // لمعة ضوء تمر على سطح المنتج (مقصوصة بشكل المنتج)
    if (glintU >= 0 && glintU <= 1 && cache.glint) {
      const gc = cache.glint.getContext("2d"), dw = cache.glint.width, dh = cache.glint.height;
      gc.globalCompositeOperation = "source-over"; gc.clearRect(0, 0, dw, dh);
      const pos = lerp(-0.5, 1.5, easeInOut(glintU)) * dw * (dir > 0 ? 1 : 1);
      const g = gc.createLinearGradient(pos - dw * 0.18, 0, pos + dw * 0.18, dh * 0.4);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,0.8)"); g.addColorStop(1, "rgba(255,255,255,0)");
      gc.fillStyle = g; gc.fillRect(0, 0, dw, dh);
      gc.globalCompositeOperation = "destination-in"; gc.drawImage(cache.lit, 0, 0);
      c.globalCompositeOperation = "screen"; c.globalAlpha = 0.65; c.drawImage(cache.glint, -p.dw / 2, -p.dh, p.dw, p.dh); c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
    }
  }
  c.restore();
}

/* العنوان خلف المنتج (عمق الطبقات): حبر الإعلان بخط ضخم يغطيه المنتج جزئياً */
export function drawTitleBehind(c, plan, fonts, head) {
  const T = plan.text.title, P = plan.P, W = plan.W;
  const e = easeOut(head.p) * head.v;
  c.save();
  c.globalAlpha *= e;
  drawText(c, fonts, T, P.ink, { bold: true, maxLines: 2, dy: (1 - easeOut(head.p)) * W * 0.05, shadow: P.dark ? { color: "rgba(0,0,0,0.35)", blur: W * 0.02, dy: 3 } : null });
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

function countUp(text, p) {
  const m = String(text).match(/\d[\d,]*(?:\.\d+)?/);
  if (!m) return text;
  const n = parseFloat(m[0].replace(/,/g, ""));
  if (!isFinite(n) || n <= 0 || p >= 1) return text;
  const dec = (m[0].split(".")[1] || "").length;
  const v = n * easeOut(p);
  return text.replace(m[0], dec ? v.toFixed(dec) : String(Math.round(v)));
}

export function drawUI(c, plan, fonts, G, t, D, assets, still) {
  const { W, H, P, rtl } = plan;
  const T = plan.text;
  const shadowT = P.dark ? { color: "rgba(0,0,0,0.5)", blur: W * 0.014, dy: 2 } : null;
  const hv = G.head.v, fv = G.feats.v, bv = G.buy.v;
  const hp = easeOut(G.head.p), fp = G.feats.p, bp = G.buy.p;

  // لوح تدرّج ناعم خلف عمود النص في التصميم الجانبي (لا صندوق حاد)
  if (plan.sideColumn && hp > 0) {
    const sc = plan.sideColumn, edge = sc.side === "right" ? W : 0, inner = sc.side === "right" ? sc.left - W * 0.08 : sc.left + sc.width + W * 0.08;
    const g = c.createLinearGradient(edge, 0, inner, 0);
    const base = plan.set.dark ? "#000000" : mix(plan.set.wall[1], "#FFFFFF", 0.5);
    g.addColorStop(0, rgba(base, 0.55 * hp * hv)); g.addColorStop(1, rgba(base, 0));
    c.fillStyle = g; c.fillRect(Math.min(edge, inner), 0, Math.abs(inner - edge), H);
  }

  // الشعار + اسم المحل
  if (T.brand) {
    c.save(); c.globalAlpha *= hp * hv;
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
      c.lineWidth = 2; c.strokeStyle = rgba(P.accent, 0.9); c.beginPath(); c.arc(lx + d / 2, ly + d / 2, d / 2, 0, Math.PI * 2); c.stroke();
    }
    c.restore();
  }

  // العنوان (إن لم يكن خلف المنتج)
  if (T.title && !T.title.behind) drawText(c, fonts, T.title, P.ink, { bold: true, maxLines: 2, alpha: hp * hv, dy: (1 - hp) * W * 0.04, shadow: shadowT });
  if (T.sub) drawText(c, fonts, T.sub, P.sub, { bold: false, maxLines: 3, alpha: easeOut(clamp(G.head.p * 1.3 - 0.3, 0, 1)) * hv, dy: (1 - hp) * W * 0.03, vAlign: "top" });

  // الميزات
  (T.features || []).forEach((f, i) => {
    const e = easeBack(clamp(fp * 1.4 - i * 0.2, 0, 1)) * fv;
    if (e <= 0) return;
    c.save();
    const cx = f.box.left + f.box.width / 2, cy = f.box.top + f.box.height / 2;
    c.translate(cx, cy); c.scale(e, e); c.translate(-cx, -cy);
    pill(c, f.box, rgba(P.dark ? "#FFFFFF" : P.accent, P.dark ? 0.12 : 0.14), null, rgba(P.accent, 0.8), 1.6);
    c.fillStyle = P.accent; c.beginPath();
    const dx = rtl ? f.box.left + f.box.width - f.box.height * 0.42 : f.box.left + f.box.height * 0.42;
    c.arc(dx, cy, f.box.height * 0.11, 0, Math.PI * 2); c.fill();
    const inner = { ...f, box: { left: f.box.left + f.box.height * 0.75, top: f.box.top, width: f.box.width - f.box.height * 1.25, height: f.box.height } };
    drawText(c, fonts, inner, P.ink, { bold: true, maxLines: 1, align: "center" });
    c.restore();
  });
  (T.featuresList || []).forEach((f, i) => {
    const e = easeOut(clamp(fp * 1.4 - i * 0.2, 0, 1)) * fv;
    if (e <= 0) return;
    const dotX = rtl ? f.box.left + f.box.width - f.size * 0.4 : f.box.left + f.size * 0.4;
    c.save(); c.globalAlpha *= e; c.translate(0, (1 - e) * W * 0.02);
    c.fillStyle = P.accent; c.beginPath(); c.arc(dotX, f.box.top + f.box.height / 2, f.size * 0.2, 0, Math.PI * 2); c.fill();
    const inner = { ...f, box: { left: f.box.left + (rtl ? 0 : f.size), top: f.box.top, width: f.box.width - f.size, height: f.box.height } };
    drawText(c, fonts, inner, P.ink, { bold: true, maxLines: 1 });
    c.restore();
  });

  // شارة الخصم: تصميم مختلف لكل نوع (نسبة، مبلغ، توصيل مجاني، 1+1، جديد، كمية محدودة)
  if (T.discount) {
    const e = easeBack(clamp(G.buy.p * 1.3, 0, 1)) * bv;
    const ee = still ? 1 : e;
    if (ee > 0) {
      const d = classifyDiscount(T.discount.text, plan.language || (rtl ? "ar" : "en"));
      const b = T.discount.box, cx = b.left + b.width / 2, cy = b.top + b.height / 2, R = (b.width / 2) * 1.18;
      c.save(); c.translate(cx, cy); c.rotate(d.kind === "percent" || d.kind === "other" ? -0.14 : -0.08); c.scale(ee, ee);
      const g = c.createLinearGradient(0, -R, 0, R); g.addColorStop(0, d.c1); g.addColorStop(1, d.c2);
      c.shadowColor = "rgba(0,0,0,0.35)"; c.shadowBlur = W * 0.015; c.shadowOffsetY = W * 0.006; c.fillStyle = g;
      const ink = d.dark ? "#3A2600" : "#FFFFFF";
      const two = (v, lb, vs = 0.4) => {
        c.shadowColor = "transparent";
        if (lb) {
          drawText(c, fonts, { text: v, size: R * vs * 1.25, box: { left: -R * 0.8, top: -R * 0.62, width: R * 1.6, height: R * 0.95 }, align: "center" }, ink, { bold: true, maxLines: 1 });
          drawText(c, fonts, { text: lb, size: R * 0.3, box: { left: -R * 0.8, top: R * 0.2, width: R * 1.6, height: R * 0.5 }, align: "center" }, ink, { bold: true, maxLines: 1 });
        } else drawText(c, fonts, { text: v, size: R * 0.3, box: { left: -R * 0.8, top: -R * 0.6, width: R * 1.6, height: R * 1.2 }, align: "center" }, ink, { bold: true, maxLines: 2 });
      };
      if (d.kind === "percent" || d.kind === "other") {
        c.shadowColor = rgba(d.c1, 0.65); c.shadowBlur = W * 0.04; star24(c, 0, 0, R * 1.04, R * 0.9, 24); c.fill();
        c.shadowColor = "transparent"; star24(c, 0, 0, R * 0.8, R * 0.76, 24); c.lineWidth = Math.max(2, R * 0.035); c.strokeStyle = "rgba(255,255,255,0.75)"; c.stroke();
        const gl = c.createLinearGradient(0, -R, 0, 0); gl.addColorStop(0, "rgba(255,255,255,0.45)"); gl.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = gl; c.beginPath(); c.ellipse(0, -R * 0.42, R * 0.62, R * 0.4, 0, 0, Math.PI * 2); c.fill();
        two(d.value, d.label, 0.46);
      }
      else if (d.kind === "amount") { // تذكرة بحافتين مثقوبتين
        roundRectPath(c, -R, -R * 0.62, R * 2, R * 1.24, R * 0.2); c.fill();
        c.globalCompositeOperation = "destination-out"; c.shadowColor = "transparent";
        for (const sx of [-R, R]) { c.beginPath(); c.arc(sx, 0, R * 0.16, 0, Math.PI * 2); c.fill(); }
        c.globalCompositeOperation = "source-over";
        c.setLineDash([R * 0.1, R * 0.08]); c.lineWidth = 2; c.strokeStyle = "rgba(58,38,0,0.55)"; c.strokeRect(-R * 0.86, -R * 0.48, R * 1.72, R * 0.96); c.setLineDash([]);
        two(d.value, d.label, 0.46);
      } else if (d.kind === "delivery") { // شاحنة صغيرة + نص
        roundRectPath(c, -R, -R * 0.62, R * 2, R * 1.24, R * 0.3); c.fill(); c.shadowColor = "transparent";
        c.fillStyle = "#FFFFFF"; c.fillRect(-R * 0.62, -R * 0.42, R * 0.62, R * 0.36); c.beginPath(); c.moveTo(0, -R * 0.3); c.lineTo(R * 0.26, -R * 0.3); c.lineTo(R * 0.4, -R * 0.1); c.lineTo(R * 0.4, -R * 0.06); c.lineTo(0, -R * 0.06); c.closePath(); c.fill();
        for (const wx of [-R * 0.4, R * 0.22]) { c.beginPath(); c.arc(wx, -R * 0.04, R * 0.075, 0, Math.PI * 2); c.fill(); }
        drawText(c, fonts, { text: `${d.label} ${d.value}`, size: R * 0.3, box: { left: -R * 0.9, top: R * 0.06, width: R * 1.8, height: R * 0.46 }, align: "center" }, "#FFFFFF", { bold: true, maxLines: 1 });
      } else if (d.kind === "bogo") { c.beginPath(); c.arc(0, 0, R * 0.92, 0, Math.PI * 2); c.fill(); c.shadowColor = "transparent"; c.lineWidth = R * 0.05; c.strokeStyle = "rgba(255,255,255,0.7)"; c.setLineDash([R * 0.09, R * 0.07]); c.beginPath(); c.arc(0, 0, R * 0.78, 0, Math.PI * 2); c.stroke(); c.setLineDash([]); two(d.value, d.label, 0.5); }
      else { roundRectPath(c, -R, -R * 0.4, R * 2, R * 0.8, R * 0.4); c.fill(); two(d.value, "", 1); }
      c.restore();
    }
  }
  // السعر (يعدّ تصاعدياً) والزر
  if (T.price) {
    const e = easeBack(clamp(bp * 1.4, 0, 1)) * bv;
    if (e > 0) {
      const b = T.price.box;
      c.save(); c.translate(b.left + b.width / 2, b.top + b.height / 2); c.scale(e, e); c.translate(-(b.left + b.width / 2), -(b.top + b.height / 2));
      const g = c.createLinearGradient(b.left, b.top, b.left, b.top + b.height); g.addColorStop(0, mix(P.accent, "#FFFFFF", 0.18)); g.addColorStop(1, P.accent);
      c.shadowColor = rgba(P.accent, 0.5); c.shadowBlur = W * 0.02; c.shadowOffsetY = W * 0.008;
      const ui = plan.ui || { r: 0.5, price: "accent" };
      const pFill = ui.price === "ink" ? P.ink : ui.price === "light" ? "#FFFFFF" : g;
      pill(c, b, pFill, b.height * ui.r); c.shadowColor = "transparent";
      const pInk = ui.price === "light" ? P.accent : ui.price === "ink" ? (P.dark ? "#111" : "#FFFFFF") : "#FFFFFF";
      const hasOld = !!T.oldPrice;
      // لمعة علوية + حدّ ذهبي رفيع: بطاقة سعر مصقولة بدل صندوق مسطح
      const hl = c.createLinearGradient(0, b.top, 0, b.top + b.height); hl.addColorStop(0, "rgba(255,255,255,0.3)"); hl.addColorStop(0.55, "rgba(255,255,255,0)");
      pill(c, b, hl, b.height * ui.r, ui.price === "light" ? rgba(P.accent, 0.55) : "rgba(255,226,150,0.65)", Math.max(1.5, W * 0.0025));
      if (hasOld) { // السعر القديم مشطوب في السطر العلوي، والجديد كبير تحته
        const ot = String(T.oldPrice.text).replace(/[^\d.,٠-٩]/g, "") || T.oldPrice.text, osz = Math.min(W * 0.05, b.height * 0.33);
        const ob = { left: b.left, top: b.top + b.height * 0.1, width: b.width, height: b.height * 0.36 };
        drawText(c, fonts, { text: ot, size: osz, box: ob, align: "center" }, ui.price === "light" ? "#8A2A2A" : "#FFE9A8", { bold: true, maxLines: 1 });
        setFont(c, fonts, false, osz); const w = Math.min(ob.width, c.measureText(ot).width), my = ob.top + ob.height / 2;
        c.strokeStyle = "#FFD966"; c.lineWidth = Math.max(2, W * 0.004); c.beginPath(); c.moveTo(b.left + b.width / 2 - w / 2 - 4, my + osz * 0.14); c.lineTo(b.left + b.width / 2 + w / 2 + 4, my - osz * 0.14); c.stroke();
      }
      const pbx = hasOld ? { ...b, top: b.top + b.height * 0.4, height: b.height * 0.58 } : b;
      drawText(c, fonts, { text: still ? T.price.text : countUp(T.price.text, clamp((bp - 0.15) / 0.7, 0, 1)), size: Math.min(W * (hasOld ? 0.066 : 0.074), b.height * (hasOld ? 0.5 : 0.62)), box: pbx, align: "center" }, pInk, { bold: true, maxLines: 1 });
      c.restore();
    }
  }
  if (T.cta) {
    const e = easeBack(clamp(bp * 1.4 - 0.25, 0, 1)) * bv;
    if (e > 0) {
      const b = T.cta.box, pulse = still ? 1 : 1 + 0.02 * Math.sin(Math.max(0, t) * 4.5);
      c.save(); c.translate(b.left + b.width / 2, b.top + b.height / 2); c.scale(e * pulse, e * pulse); c.translate(-(b.left + b.width / 2), -(b.top + b.height / 2));
      c.shadowColor = "rgba(0,0,0,0.3)"; c.shadowBlur = W * 0.02; c.shadowOffsetY = W * 0.007;
      pill(c, b, P.btnBg, b.height * (plan.ui?.r ?? 0.5)); c.shadowColor = "transparent";
      const bg2 = c.createLinearGradient(0, b.top, 0, b.top + b.height); bg2.addColorStop(0, "rgba(255,255,255,0.28)"); bg2.addColorStop(0.5, "rgba(255,255,255,0)"); bg2.addColorStop(1, "rgba(0,0,0,0.12)");
      pill(c, b, bg2, b.height * (plan.ui?.r ?? 0.5));
      const ar = b.height * 0.2, ax = rtl ? b.left + b.height * 0.55 : b.left + b.width - b.height * 0.55, ay = b.top + b.height / 2, dirn = rtl ? 1 : -1; // سهم يشير نحو اتجاه القراءة
      c.strokeStyle = P.btnText; c.lineWidth = Math.max(3, W * 0.005); c.lineCap = "round"; c.lineJoin = "round"; c.globalAlpha *= 0.85;
      c.beginPath(); c.moveTo(ax + dirn * ar * 0.5, ay - ar); c.lineTo(ax - dirn * ar * 0.5, ay); c.lineTo(ax + dirn * ar * 0.5, ay + ar); c.stroke(); c.globalAlpha /= 0.85;
      drawText(c, fonts, { text: T.cta.text, size: W * 0.042, box: { left: b.left + b.height * 0.9, top: b.top, width: b.width - b.height * 1.1, height: b.height }, align: "center" }, P.btnText, { bold: true, maxLines: 1 });
      c.restore();
    }
  }

  // التذييل (بيانات التواصل)
  if (plan.footer && plan.footer.rows) {
    const e = easeOut(clamp(bp * 1.2 - 0.3, 0, 1)) * bv;
    const f = plan.footer;
    c.save(); c.globalAlpha *= e; c.translate(0, (1 - e) * f.height);
    c.fillStyle = rgba(P.dark ? "#000000" : P.ink, P.dark ? 0.55 : 0.16); c.fillRect(0, f.top, W, f.height);
    c.fillStyle = P.accent; c.fillRect(0, f.top, W, Math.max(3, W * 0.005));
    const { first, second } = f.rows;
    const fsz = W * (H > W * 1.1 ? 0.042 : 0.04), colW = W * 0.45;
    const col = (rows, x, al) => rows.slice(0, 2).forEach((txt, i) => {
      const top = f.top + f.height * (rows.length > 1 ? 0.1 + i * 0.42 : 0.32);
      drawText(c, fonts, { text: txt, size: fsz, box: { left: x, top, width: colW, height: f.height * 0.36 }, align: al }, P.ink, { bold: true, maxLines: 1 });
    });
    col(first, rtl ? W * 0.95 - colW : W * 0.05, rtl ? "right" : "left");
    col(second, rtl ? W * 0.05 : W * 0.95 - colW, rtl ? "left" : "right");
    c.restore();
  }
}

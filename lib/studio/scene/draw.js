import { clamp, lerp, easeOut, easeInOut, easeBack, rgba, mix, contrast } from "./util";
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
function setFont(c, fonts, bold, size, fam = null) { c.font = `${bold ? "700" : "400"} ${Math.round(size)}px ${fam || (bold ? fonts.bold : fonts.regular)}`; }

function wrapLines(c, text, maxW, maxLines) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = []; let cur = "";
  for (const w of words) {
    const n = cur ? cur + " " + w : w;
    if (c.measureText(n).width > maxW && cur) { lines.push(cur); cur = w; } else cur = n;
  }
  if (cur) lines.push(cur);
  if (lines.length >= 2 && lines.length <= maxLines) { // موازنة الأسطر: لا كلمة يتيمة في السطر الأخير
    const widest = (ls) => Math.max(...ls.map((l) => c.measureText(l).width));
    let best = lines;
    for (let k = 1; k <= 8; k++) {
      const w2 = maxW * (1 - k * 0.04), alt = []; let cu = "";
      for (const w of words) { const n = cu ? cu + " " + w : w; if (c.measureText(n).width > w2 && cu) { alt.push(cu); cu = w; } else cu = n; }
      if (cu) alt.push(cu);
      if (alt.length !== lines.length || alt.some((l) => c.measureText(l).width > maxW)) break;
      if (widest(alt) < widest(best) - 1) best = alt;
    }
    return best;
  }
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

function layoutText(c, fonts, text, box, size, bold, maxLines, fam = null) {
  let s = size;
  for (let i = 0; i < 40; i++) {
    setFont(c, fonts, bold, s, fam);
    c.direction = hasArabic(text) ? "rtl" : "ltr";
    const lines = wrapLines(c, text, box.width, maxLines);
    const fits = lines.every((l) => c.measureText(l).width <= box.width * 1.01) && lines.length * s * 1.25 <= box.height * 1.08;
    if (fits) return { lines, size: s };
    if (s <= size * 0.62) {
      return { lines: lines.map((l) => ellipsizeLine(c, l, box.width)), size: s };
    }
    s -= Math.max(1, size * 0.04);
  }
  setFont(c, fonts, bold, s, fam);
  return { lines: wrapLines(c, text, box.width, maxLines).map((l) => ellipsizeLine(c, l, box.width)), size: s };
}

function drawText(c, fonts, spec, color, { bold = true, align, vAlign = "middle", alpha = 1, dy = 0, maxLines = 2, shadow = null, stroke = null, fam = null } = {}) {
  if (!spec || !spec.text) return;
  const { box } = spec;
  const al = align || spec.align || "center";
  const { lines, size } = layoutText(c, fonts, spec.text, box, spec.size, bold, spec.lines ? Math.max(spec.lines, maxLines) : maxLines, fam);
  const lh = size * 1.25;
  const total = lines.length * lh;
  let y0 = vAlign === "top" ? box.top : vAlign === "bottom" ? box.top + box.height - total : box.top + (box.height - total) / 2;
  const x = al === "left" ? box.left : al === "right" ? box.left + box.width : box.left + box.width / 2;
  c.save();
  c.globalAlpha *= alpha;
  c.textAlign = al; c.textBaseline = "alphabetic"; c.fillStyle = color; // خط الأساس الأبجدي حتمي في كل المحركات؛ "middle" يختلف بين المتصفح والسيرفر (5–8px)
  const BL = size * 0.34;
  if (shadow) { c.shadowColor = shadow.color; c.shadowBlur = shadow.blur; c.shadowOffsetY = shadow.dy || 0; }
  lines.forEach((l, i) => {
    c.direction = hasArabic(l) ? "rtl" : "ltr";
    setFont(c, fonts, bold, size, fam);
    if (stroke) { c.lineWidth = stroke.w; c.strokeStyle = stroke.color; c.strokeText(l, x, y0 + i * lh + lh / 2 + dy + BL); }
    c.fillText(l, x, y0 + i * lh + lh / 2 + dy + BL);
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
import { applyMotion } from "./motion";
export function shotsFor(D, role = null, motion = null) {
  const seq = ROLE_SEQ[role] || SEQ[D >= 12 ? 15 : D >= 7 ? 10 : 5];
  const total = seq.reduce((a, [, w]) => a + w, 0);
  let t0 = 0;
  return applyMotion(seq.map(([id, w], i) => { const len = (w / total) * D; const s = { id, ...SHOTS[id], start: t0, len, end: t0 + len, trans: i ? TRANS[(i - 1) % TRANS.length] : null }; t0 += len; return s; }), motion);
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
  const shots = shotsFor(D, plan.role, plan.motion);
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
    // إطار واحد منزلق مع التفاف (بلا نسخ شبحية ولا فراغ أسود عند الحافة)
    c.drawImage(cache.tmp, off, 0); c.drawImage(cache.tmp, off + (off < 0 ? plan.W : -plan.W), 0);
    c.restore();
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
  const shots = still ? null : shotsFor(D, plan.role, plan.motion);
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
  drawDecor(c, plan);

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
  const down = (plan.base?.gap || 0) * p.dh; // فراغ شفاف أسفل صورة المنتج: ننزّل الصورة ليلامس الجزء المرئي السطح فلا يطفو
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
      const sh = cache.shadow; c.translate(bcx, by - down * 0.16); c.scale(1 / sh.s, 1 / sh.s); c.drawImage(sh.canvas, -sh.ox, -sh.oy);
      c.restore();
    }
    // 3) انعكاس
    if (cache.refl) {
      c.save(); if (plan.ped) clipTop();
      c.globalAlpha *= plan.reflect * (plan.ped ? 0.7 : 1);
      c.drawImage(cache.refl, bx - p.dw / 2, by + 1 - down, p.dw, cache.refl.height * 2);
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
  c.translate(bx, by + (p.mode === "framed" ? 0 : down));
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
  const T0 = plan.text.title, P = plan.P, W = plan.W, tp = plan.tpl, fam = (tp && fonts.faces?.[tp.font]) || null;
  const T = tp?.caps && plan.language === "en" ? { ...T0, text: String(T0.text).toUpperCase() } : T0;
  const e = easeOut(head.p) * head.v;
  c.save();
  c.globalAlpha *= e;
  drawText(c, fonts, T, P.ink, { fam, bold: true, maxLines: 2, dy: (1 - easeOut(head.p)) * W * 0.05, shadow: P.dark ? { color: "rgba(0,0,0,0.35)", blur: W * 0.02, dy: 3 } : null });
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
  const tp = plan.tpl, fam = (tp && fonts.faces?.[tp.font]) || null;
  const upper = (x) => (tp?.caps && plan.language === "en" && x?.text ? { ...x, text: String(x.text).toUpperCase() } : x);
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
    drawText(c, fonts, { ...T.brand, align: T.brand.align || "center" }, P.ink, { bold: true, maxLines: 1 });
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
  if (T.title && !T.title.behind) drawText(c, fonts, upper(T.title), P.ink, { bold: true, maxLines: 2, alpha: hp * hv, dy: (1 - hp) * W * 0.04, shadow: shadowT, fam });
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
    const inner = { ...f, box: { left: f.box.left + f.box.height * (rtl ? 0.3 : 0.72), top: f.box.top, width: f.box.width - f.box.height * 1.02, height: f.box.height } }; // منطقة للنقطة + هامش: النص لا يلامس النقطة
    drawText(c, fonts, inner, P.ink, { bold: true, maxLines: 1, align: "center" });
    c.restore();
  });
  if (T.featuresInline) {
    const e = easeOut(clamp(fp * 1.4, 0, 1)) * fv;
    if (e > 0) drawText(c, fonts, T.featuresInline, P.dark ? P.ink : mix(P.ink, P.accent, 0.25), { bold: true, maxLines: 1, alpha: e });
  }
  (T.featuresList || []).forEach((f, i) => {
    const e = easeOut(clamp(fp * 1.4 - i * 0.2, 0, 1)) * fv;
    if (e <= 0) return;
    const dotX = rtl ? f.box.left + f.box.width - f.size * 0.4 : f.box.left + f.size * 0.4;
    c.save(); c.globalAlpha *= e; c.translate(0, (1 - e) * W * 0.02);
    let inner;
    if (tp?.feat === "numbered" && f.n) { // قائمة مرقّمة بأسلوب المجلات: رقم بلون الهوية + خط فاصل رفيع
      const nw = f.size * 1.7, nx = rtl ? f.box.left + f.box.width - nw : f.box.left;
      drawText(c, fonts, { text: String(f.n).padStart(2, "0"), size: f.size * 0.95, box: { left: nx, top: f.box.top, width: nw, height: f.box.height }, align: rtl ? "right" : "left" }, P.accent, { bold: true, maxLines: 1 });
      c.fillStyle = rgba(P.ink, 0.22); c.fillRect(f.box.left, f.box.top + f.box.height + f.size * 0.12, f.box.width, Math.max(1.5, W * 0.0014));
      inner = { ...f, box: { left: f.box.left + (rtl ? 0 : nw), top: f.box.top, width: f.box.width - nw, height: f.box.height } };
    } else {
      c.fillStyle = P.accent; c.beginPath(); c.arc(dotX, f.box.top + f.box.height / 2, f.size * 0.2, 0, Math.PI * 2); c.fill();
      inner = { ...f, box: { left: f.box.left + (rtl ? 0 : f.size), top: f.box.top, width: f.box.width - f.size, height: f.box.height } };
    }
    drawText(c, fonts, inner, P.ink, { bold: true, maxLines: 1 });
    c.restore();
  });

  // شارة الخصم: تصميم مختلف لكل نوع (نسبة، مبلغ، توصيل مجاني، 1+1، جديد، كمية محدودة)
  if (T.discount) {
    const e = easeBack(clamp(G.buy.p * 1.3, 0, 1)) * bv;
    const ee = still ? 1 : e;
    if (ee > 0) {
      const d = classifyDiscount(T.discount.text, plan.language || (rtl ? "ar" : "en"));
      if (tp && tp.badge !== "burst") drawBadgeStyled(c, fonts, plan, T.discount, d, ee, fam);
      else {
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
  }
  // السعر (يعدّ تصاعدياً) والزر
  if (T.price && tp && tp.price !== "pill") {
    const e = easeBack(clamp(bp * 1.4, 0, 1)) * bv;
    if (e > 0) drawPriceStyled(c, fonts, plan, T, still ? T.price.text : countUp(T.price.text, clamp((bp - 0.15) / 0.7, 0, 1)), e, fam);
  } else if (T.price) {
    const e = easeBack(clamp(bp * 1.4, 0, 1)) * bv;
    if (e > 0) {
      const b = T.price.box;
      c.save(); c.translate(b.left + b.width / 2, b.top + b.height / 2); c.scale(e, e); c.translate(-(b.left + b.width / 2), -(b.top + b.height / 2));
      const g = c.createLinearGradient(b.left, b.top, b.left, b.top + b.height); g.addColorStop(0, mix(P.accent, "#FFFFFF", 0.18)); g.addColorStop(1, P.accent);
      c.shadowColor = rgba(P.accent, 0.5); c.shadowBlur = W * 0.02; c.shadowOffsetY = W * 0.008;
      const ui = plan.ui || { r: 0.5, price: "accent" };
      const pFill = ui.price === "ink" ? P.ink : ui.price === "light" ? "#FFFFFF" : g;
      pill(c, b, pFill, b.height * ui.r); c.shadowColor = "transparent";
      const pInk = ui.price === "light" ? readableOn(P.accent, "#FFFFFF") : ui.price === "ink" ? (P.dark ? "#111" : "#FFFFFF") : inkOn(P.accent);
      const hasOld = !!T.oldPrice;
      // لمعة علوية + حدّ ذهبي رفيع: بطاقة سعر مصقولة بدل صندوق مسطح
      const hl = c.createLinearGradient(0, b.top, 0, b.top + b.height); hl.addColorStop(0, "rgba(255,255,255,0.3)"); hl.addColorStop(0.55, "rgba(255,255,255,0)");
      pill(c, b, hl, b.height * ui.r, ui.price === "light" ? rgba(P.accent, 0.55) : "rgba(255,226,150,0.65)", Math.max(1.5, W * 0.0025));
      if (hasOld) { // السعر القديم مشطوب في السطر العلوي، والجديد كبير تحته
        const ot = String(T.oldPrice.text).replace(/[^\d.,٠-٩]/g, "").replace(/^[.,]+|[.,]+$/g, "") || T.oldPrice.text, osz = Math.min(W * 0.05, b.height * 0.33);
        const ob = { left: b.left, top: b.top + b.height * 0.1, width: b.width, height: b.height * 0.36 };
        drawText(c, fonts, { text: ot, size: osz, box: ob, align: "center" }, ui.price === "light" ? "#7A2020" : mix(inkOn(P.accent), P.accent, 0.12), { bold: true, maxLines: 1 });
        setFont(c, fonts, false, osz); const w = Math.min(ob.width, c.measureText(ot).width), my = ob.top + ob.height / 2;
        c.strokeStyle = ui.price === "light" ? "#7A2020" : inkOn(P.accent); c.lineWidth = Math.max(2, W * 0.004); c.beginPath(); c.moveTo(b.left + b.width / 2 - w / 2 - 4, my + osz * 0.14); c.lineTo(b.left + b.width / 2 + w / 2 + 4, my - osz * 0.14); c.stroke();
      }
      const pbx = hasOld ? { ...b, top: b.top + b.height * 0.4, height: b.height * 0.58 } : b;
      drawText(c, fonts, { text: still ? T.price.text : countUp(T.price.text, clamp((bp - 0.15) / 0.7, 0, 1)), size: Math.min(W * (hasOld ? 0.066 : 0.074), b.height * (hasOld ? 0.5 : 0.62)), box: pbx, align: "center" }, pInk, { bold: true, maxLines: 1 });
      c.restore();
    }
  }
  if (T.cta && tp && tp.cta !== "pill") {
    const e = easeBack(clamp(bp * 1.4 - 0.25, 0, 1)) * bv;
    if (e > 0) drawCtaStyled(c, fonts, plan, T.cta, e, still ? 1 : 1 + 0.02 * Math.sin(Math.max(0, t) * 4.5), fam);
  } else if (T.cta) {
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
  if (plan.footer && plan.footer.rows && tp && tp.footer !== "bar") drawFooterStyled(c, fonts, plan, easeOut(clamp(bp * 1.2 - 0.3, 0, 1)) * bv);
  else if (plan.footer && plan.footer.rows) {
    const e = easeOut(clamp(bp * 1.2 - 0.3, 0, 1)) * bv;
    const f = plan.footer;
    c.save(); c.globalAlpha *= e; c.translate(0, (1 - e) * f.height);
    c.fillStyle = rgba(P.dark ? "#000000" : P.ink, P.dark ? 0.55 : 0.16); c.fillRect(0, f.top, W, f.height);
    c.fillStyle = P.accent; c.fillRect(0, f.top, W, Math.max(3, W * 0.005));
    const { first, second } = f.rows;
    const fsz = W * (H > W * 1.1 ? 0.04 : 0.038), colW = W * 0.42; // عمودان بينهما فراغ 6% على الأقل؛ النص يتقلّص تلقائياً إن ضاق
    const col = (rows, x, al) => rows.slice(0, 2).forEach((txt, i) => {
      const top = f.top + f.height * (rows.length > 1 ? 0.1 + i * 0.42 : 0.32);
      drawText(c, fonts, { text: txt, size: fsz, box: { left: x, top, width: colW, height: f.height * 0.36 }, align: al }, P.ink, { bold: true, maxLines: 1 });
    });
    col(first, rtl ? W * 0.95 - colW : W * 0.05, rtl ? "right" : "left");
    col(second, rtl ? W * 0.05 : W * 0.95 - colW, rtl ? "left" : "right");
    c.restore();
  }
}

/* ============================================================
 *  عناصر الإعلان حسب هوية القالب (M2): ديكور، شارات، أسعار، أزرار، تذييل
 *  كلها ترسم على الكانفس نفسه (سيرفر/متصفح) وقابلة لإعادة الاستخدام في الفيديو.
 * ============================================================ */
const inkOn = (bg) => (contrast("#FFFFFF", bg) >= 3.4 ? "#FFFFFF" : "#16120C");
const accentGrad = (c, P, y0, y1) => { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, mix(P.accent, "#FFFFFF", 0.22)); g.addColorStop(1, mix(P.accent, "#000000", 0.18)); return g; };

function arrowGlyph(c, cx, cy, r, rtl, color, lw) {
  const dir = rtl ? 1 : -1; // يشير نحو اتجاه القراءة
  c.save(); c.strokeStyle = color; c.lineWidth = lw; c.lineCap = "round"; c.lineJoin = "round";
  c.beginPath(); c.moveTo(cx + dir * r * 0.5, cy - r); c.lineTo(cx - dir * r * 0.5, cy); c.lineTo(cx + dir * r * 0.5, cy + r); c.stroke(); c.restore();
}

/* لوح خلف المنتج (مستطيل/قرص)، شريطان سينمائيان، وتعتيم أسفل العنوان */
function drawDecor(c, plan) {
  const D = plan.decor; if (!D || !plan.tpl) return;
  const { W, H, P } = plan, dark = plan.set.dark;
  if (D.panel) {
    const pn = D.panel;
    c.save();
    if (pn.shape === "circle") {
      const g = c.createRadialGradient(pn.cx, pn.cy - pn.r * 0.3, pn.r * 0.1, pn.cx, pn.cy, pn.r);
      g.addColorStop(0, rgba(mix(P.accent, "#FFFFFF", dark ? 0.15 : 0.55), dark ? 0.55 : 0.9)); g.addColorStop(1, rgba(P.accent, dark ? 0.28 : 0.45));
      c.shadowColor = "rgba(0,0,0,0.28)"; c.shadowBlur = W * 0.04; c.shadowOffsetY = W * 0.015;
      c.fillStyle = g; c.beginPath(); c.arc(pn.cx, pn.cy, pn.r, 0, Math.PI * 2); c.fill();
      c.shadowColor = "transparent"; c.lineWidth = Math.max(2, W * 0.003); c.strokeStyle = rgba("#FFFFFF", dark ? 0.35 : 0.8); c.beginPath(); c.arc(pn.cx, pn.cy, pn.r * 1.045, 0, Math.PI * 2); c.stroke();
    } else {
      const g = c.createLinearGradient(pn.left, pn.top, pn.left + pn.width, pn.top + pn.height);
      g.addColorStop(0, rgba(mix(P.accent, dark ? "#000000" : "#FFFFFF", dark ? 0.35 : 0.62), dark ? 0.78 : 0.92)); g.addColorStop(1, rgba(mix(P.accent, dark ? "#000000" : "#FFFFFF", dark ? 0.15 : 0.35), dark ? 0.78 : 0.92));
      c.shadowColor = "rgba(0,0,0,0.25)"; c.shadowBlur = W * 0.03; c.shadowOffsetY = W * 0.01;
      c.fillStyle = g; c.fillRect(pn.left, pn.top, pn.width, pn.height);
      c.shadowColor = "transparent"; c.fillStyle = rgba(P.accent, 0.9); const rw = Math.max(4, W * 0.006); // خط لوني رفيع على حافة اللوح
      c.fillRect(plan.rtl ? pn.left + pn.width - rw : pn.left, pn.top, rw, pn.height);
    }
    c.restore();
  }
  if (D.fadeBottom) {
    const g = c.createLinearGradient(0, D.fadeBottom.top, 0, H);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.5, `rgba(0,0,0,${dark ? 0.55 : 0.0})`); g.addColorStop(1, `rgba(0,0,0,${dark ? 0.8 : 0.0})`);
    c.fillStyle = g; c.fillRect(0, D.fadeBottom.top, W, H - D.fadeBottom.top);
  }
  if (D.bars) {
    const b = D.bars, bc = dark ? "#000000" : mix(plan.set.wall[1], "#000000", 0.82);
    c.fillStyle = bc; c.fillRect(0, 0, W, b.top);
    if (b.bottom) c.fillRect(0, H - b.bottom, W, b.bottom);
    c.fillStyle = rgba(P.accent, 0.9); c.fillRect(0, b.top, W, Math.max(2, W * 0.002));
    if (b.bottom) c.fillRect(0, H - b.bottom - Math.max(2, W * 0.002), W, Math.max(2, W * 0.002));
  }
}

/* ---- الشارات ---- */
function drawBadgeStyled(c, fonts, plan, disc, d, ee, fam) {
  const { P, W } = plan, tp = plan.tpl, kind = tp.badge, b = disc.box; if (!b) return;
  const cx = b.left + b.width / 2, cy = b.top + b.height / 2, w = b.width, h = b.height;
  const fill = P.accent, ink = inkOn(fill), dark = plan.set.dark;
  const val = d.value, lab = d.label;
  const two = (vTxt, lTxt, area, col, vs = 0.5) => { // سطر القيمة الكبير + سطر التسمية الصغير ضمن مساحة
    if (lTxt) {
      drawText(c, fonts, { text: vTxt, size: area.h * vs, box: { left: area.x, top: area.y, width: area.w, height: area.h * 0.62 }, align: "center" }, col, { bold: true, maxLines: 1, fam });
      drawText(c, fonts, { text: lTxt, size: area.h * 0.22, box: { left: area.x, top: area.y + area.h * 0.58, width: area.w, height: area.h * 0.34 }, align: "center" }, col, { bold: true, maxLines: 1 });
    } else drawText(c, fonts, { text: vTxt, size: area.h * 0.3, box: { left: area.x, top: area.y, width: area.w, height: area.h }, align: "center" }, col, { bold: true, maxLines: 2, fam });
  };
  c.save();
  if (kind === "ribbon") {
    const side = disc.corner === "right" ? 1 : -1, sz = disc.size || w, bw = sz * 0.34;
    const ox = side === 1 ? W : 0, oy = plan.layout.safeTop;
    c.beginPath(); c.rect(side === 1 ? W - sz * 1.1 : 0, oy, sz * 1.1, sz * 1.1); c.clip();
    c.translate(ox + (side === 1 ? -sz * 0.44 : sz * 0.44), oy + sz * 0.44); c.rotate(side === 1 ? Math.PI / 4 : -Math.PI / 4); c.scale(ee, ee);
    c.shadowColor = "rgba(0,0,0,0.3)"; c.shadowBlur = W * 0.012; c.shadowOffsetY = W * 0.004;
    c.fillStyle = accentGrad(c, P, -bw / 2, bw / 2); c.fillRect(-sz * 0.8, -bw / 2, sz * 1.6, bw); c.shadowColor = "transparent";
    c.strokeStyle = rgba("#FFFFFF", 0.55); c.lineWidth = Math.max(1.5, W * 0.002); c.setLineDash([bw * 0.12, bw * 0.1]); c.strokeRect(-sz * 0.8, -bw * 0.38, sz * 1.6, bw * 0.76); c.setLineDash([]);
    drawText(c, fonts, { text: lab ? `${val} ${lab}` : val, size: bw * 0.56, box: { left: -sz * 0.42, top: -bw / 2, width: sz * 0.84, height: bw }, align: "center" }, ink, { bold: true, maxLines: 1, fam });
    c.restore(); return;
  }
  c.translate(cx, cy); c.scale(ee, ee);
  const rot = kind === "stamp" ? -0.1 : kind === "tag" ? -0.06 : 0;
  c.rotate(rot);
  c.shadowColor = "rgba(0,0,0,0.3)"; c.shadowBlur = W * 0.014; c.shadowOffsetY = W * 0.005;
  if (kind === "seal") { // ختم فاخر: دائرتان بلون الهوية، بلا أحمر
    const r = Math.min(w, h) / 2;
    c.fillStyle = accentGrad(c, P, -r, r); c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill(); c.shadowColor = "transparent";
    c.lineWidth = Math.max(1.5, r * 0.035); c.strokeStyle = rgba(ink, 0.7); c.beginPath(); c.arc(0, 0, r * 0.86, 0, Math.PI * 2); c.stroke();
    c.setLineDash([r * 0.05, r * 0.08]); c.beginPath(); c.arc(0, 0, r * 0.76, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    two(val, lab, { x: -r * 0.66, y: -r * 0.62, w: r * 1.32, h: r * 1.24 }, ink, 0.5);
  } else if (kind === "ring") { // حلقة رفيعة شفافة: أنيقة ولا تحجب ما خلفها
    const r = Math.min(w, h) / 2;
    c.fillStyle = rgba(dark ? "#000000" : "#FFFFFF", dark ? 0.35 : 0.55); c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill(); c.shadowColor = "transparent";
    c.lineWidth = Math.max(2, r * 0.045); c.strokeStyle = P.accent; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
    c.lineWidth = Math.max(1, r * 0.02); c.strokeStyle = rgba(P.accent, 0.6); c.beginPath(); c.arc(0, 0, r * 0.86, 0, Math.PI * 2); c.stroke();
    two(val, lab, { x: -r * 0.7, y: -r * 0.64, w: r * 1.4, h: r * 1.28 }, P.ink, 0.5);
  } else if (kind === "diamond") {
    const r = Math.min(w, h) / 2 * 0.98;
    c.save(); c.rotate(Math.PI / 4); c.fillStyle = accentGrad(c, P, -r, r); roundRectPath(c, -r * 0.72, -r * 0.72, r * 1.44, r * 1.44, r * 0.12); c.fill(); c.shadowColor = "transparent";
    c.lineWidth = Math.max(1.5, r * 0.04); c.strokeStyle = rgba(ink, 0.6); roundRectPath(c, -r * 0.6, -r * 0.6, r * 1.2, r * 1.2, r * 0.08); c.stroke(); c.restore();
    two(val, lab, { x: -r * 0.6, y: -r * 0.55, w: r * 1.2, h: r * 1.1 }, ink, 0.5);
  } else if (kind === "tag") { // بطاقة معلّقة بثقب
    roundRectPath(c, -w / 2, -h / 2, w, h, h * 0.18); c.fillStyle = accentGrad(c, P, -h / 2, h / 2); c.fill(); c.shadowColor = "transparent";
    c.fillStyle = rgba(mix(P.accent, "#000000", 0.55), 0.7); c.beginPath(); c.arc(plan.rtl ? w / 2 - h * 0.2 : -w / 2 + h * 0.2, 0, h * 0.07, 0, Math.PI * 2); c.fill();
    const x0 = plan.rtl ? -w / 2 + h * 0.1 : -w / 2 + h * 0.4;
    two(val, lab, { x: x0, y: -h * 0.46, w: w - h * 0.5, h: h * 0.92 }, ink, 0.52);
  } else if (kind === "flag") { // راية بنهاية مشطوبة
    const n = h * 0.28;
    c.beginPath(); c.moveTo(-w / 2, -h / 2); c.lineTo(w / 2, -h / 2); c.lineTo(w / 2 - n, 0); c.lineTo(w / 2, h / 2); c.lineTo(-w / 2, h / 2); c.closePath();
    c.fillStyle = accentGrad(c, P, -h / 2, h / 2); c.fill(); c.shadowColor = "transparent";
    if (plan.rtl) c.scale(-1, 1);
    c.save(); if (plan.rtl) c.scale(-1, 1);
    two(val, lab, { x: -w * 0.38 + (plan.rtl ? n * 0.3 : 0), y: -h * 0.46, w: w * 0.7, h: h * 0.92 }, ink, 0.52); c.restore();
  } else if (kind === "stamp") { // ختم مطبوع: إطار مزدوج وخلفية شبه شفافة
    c.fillStyle = rgba(dark ? "#000000" : "#FFFFFF", 0.72); roundRectPath(c, -w / 2, -h / 2, w, h, h * 0.12); c.fill(); c.shadowColor = "transparent";
    c.lineWidth = Math.max(2.5, h * 0.05); c.strokeStyle = P.accent; roundRectPath(c, -w / 2, -h / 2, w, h, h * 0.12); c.stroke();
    c.lineWidth = Math.max(1, h * 0.02); roundRectPath(c, -w / 2 + h * 0.09, -h / 2 + h * 0.09, w - h * 0.18, h - h * 0.18, h * 0.06); c.stroke();
    two(val, lab, { x: -w * 0.42, y: -h * 0.4, w: w * 0.84, h: h * 0.8 }, P.accent, 0.5);
  } else { // pill (حبة): قيمة + تسمية في سطر واحد
    roundRectPath(c, -w / 2, -h / 2, w, h, h / 2); c.fillStyle = accentGrad(c, P, -h / 2, h / 2); c.fill(); c.shadowColor = "transparent";
    drawText(c, fonts, { text: lab ? `${val} ${lab}` : val, size: h * 0.46, box: { left: -w * 0.46, top: -h / 2, width: w * 0.92, height: h }, align: "center" }, ink, { bold: true, maxLines: 1, fam });
  }
  c.restore();
}

/* ---- الأسعار ---- */
function splitPrice(text) {
  const t = String(text).trim(), m = t.match(/^([^\d]*?)\s*(\d[\d.,]*)\s*(.*)$/);
  if (!m) return { num: t, cur: "" };
  const pre = m[1].trim(), post = m[3].trim();
  return { num: m[2], cur: post || pre };
}
// لون نص يقرأ بوضوح (≥4.5) فوق خلفية معيّنة: نُغمّق اللون تدريجياً بدل ترك أصفر على أبيض
function readableOn(col, bg) { let k = 0, c0 = col; while (contrast(c0, bg) < 4.5 && k < 20) { k++; c0 = mix(col, "#000000", k * 0.06); } return c0; }
function drawPriceStyled(c, fonts, plan, T, text, e, fam) {
  const { P, rtl } = plan, W = plan.W > plan.H * 1.2 ? plan.H : plan.W, tp = plan.tpl, b = T.price.box, hasOld = !!T.oldPrice, style = tp.price;
  const { num, cur } = splitPrice(text);
  c.save();
  const cx = b.left + b.width / 2, cy = b.top + b.height / 2; c.translate(cx, cy); c.scale(e, e); c.translate(-cx, -cy);
  const al = style === "plain" ? (rtl ? "right" : "left") : "center";
  let inner = b, numCol = P.ink, curCol = contrast(P.accent, (P.bg && P.bg[0]) || "#FFFFFF") >= 3 ? P.accent : P.ink, oldCol = P.sub;
  if (style === "tag" || style === "band") {
    const fill = P.accent, ink = inkOn(fill);
    c.shadowColor = "rgba(0,0,0,0.28)"; c.shadowBlur = W * 0.014; c.shadowOffsetY = W * 0.005;
    roundRectPath(c, b.left, b.top, b.width, b.height, b.height * 0.16); c.fillStyle = accentGrad(c, P, b.top, b.top + b.height); c.fill(); c.shadowColor = "transparent";
    c.fillStyle = rgba(mix(P.accent, "#000000", 0.55), 0.55); for (const sx of [b.left + b.height * 0.2, b.left + b.width - b.height * 0.2]) { c.beginPath(); c.arc(sx, cy, b.height * 0.045, 0, Math.PI * 2); c.fill(); } // ثقبان زخرفيان (لا نمسح البكسلات: الكانفس نهائي)
    numCol = ink; curCol = ink; oldCol = rgba(ink, 0.85);
  } else if (style === "outline") {
    c.fillStyle = rgba(plan.set.dark ? "#000000" : "#FFFFFF", plan.set.dark ? 0.35 : 0.5); roundRectPath(c, b.left, b.top, b.width, b.height, b.height * 0.2); c.fill();
    c.lineWidth = Math.max(2.5, W * 0.0035); c.strokeStyle = P.accent; roundRectPath(c, b.left, b.top, b.width, b.height, b.height * 0.2); c.stroke();
  }
  const padX = style === "plain" ? 0 : b.height * 0.28;
  inner = { left: b.left + padX, top: b.top, width: b.width - padX * 2, height: b.height };
  // السعر القديم: سطر مشطوب فوق السعر الجديد
  let nb = inner;
  if (hasOld) {
    const ot = String(T.oldPrice.text).replace(/[^\d.,٠-٩]/g, "").replace(/^[.,]+|[.,]+$/g, "") || T.oldPrice.text;
    const osz = Math.min(W * 0.042, inner.height * 0.26), ob = { left: inner.left, top: inner.top + inner.height * 0.04, width: inner.width, height: inner.height * 0.28 };
    drawText(c, fonts, { text: ot, size: osz, box: ob, align: al }, oldCol, { bold: false, maxLines: 1 });
    setFont(c, fonts, false, osz); const tw = Math.min(ob.width, c.measureText(ot).width), my = ob.top + ob.height / 2;
    const x0 = al === "center" ? inner.left + inner.width / 2 - tw / 2 : al === "right" ? inner.left + inner.width - tw : inner.left;
    c.strokeStyle = oldCol; c.lineWidth = Math.max(2, W * 0.0028); c.beginPath(); c.moveTo(x0 - 3, my + osz * 0.12); c.lineTo(x0 + tw + 3, my - osz * 0.12); c.stroke();
    nb = { left: inner.left, top: inner.top + inner.height * 0.32, width: inner.width, height: inner.height * 0.66 };
  }
  // الرقم كبير والعملة أصغر بجانبه (كل جزء يُرسم منفصلاً فلا يتبدل ترتيب RTL/LTR)
  let nsz = Math.min(nb.height * 0.82, W * 0.095);
  setFont(c, fonts, true, nsz, fam); c.direction = "ltr";
  let nw = c.measureText(num).width, csz = nsz * 0.5, gap = nsz * 0.12;
  if (cur) { setFont(c, fonts, true, csz); c.direction = hasArabic(cur) ? "rtl" : "ltr"; }
  let cw = cur ? c.measureText(cur).width : 0;
  const total = () => nw + (cur ? gap + cw : 0);
  let guard = 0; while (total() > nb.width && guard++ < 30) { nsz *= 0.94; csz = nsz * 0.5; gap = nsz * 0.12; setFont(c, fonts, true, nsz, fam); c.direction = "ltr"; nw = c.measureText(num).width; if (cur) { setFont(c, fonts, true, csz); c.direction = hasArabic(cur) ? "rtl" : "ltr"; cw = c.measureText(cur).width; } }
  const tw = total();
  const x0 = al === "center" ? nb.left + (nb.width - tw) / 2 : al === "right" ? nb.left + nb.width - tw : nb.left;
  const my = nb.top + nb.height / 2;
  c.textBaseline = "alphabetic";
  const baseY = my + nsz * 0.34;
  // في RTL: الرقم عند اليمين والعملة على يساره؛ في LTR: الرقم ثم العملة
  const numX = rtl && cur ? x0 + cw + gap : x0, curX = rtl ? x0 : x0 + nw + gap;
  setFont(c, fonts, true, nsz, fam); c.direction = "ltr"; c.textAlign = "left"; c.fillStyle = numCol; c.fillText(num, numX, baseY);
  if (cur) { setFont(c, fonts, true, csz); c.direction = hasArabic(cur) ? "rtl" : "ltr"; c.textAlign = "left"; c.fillStyle = curCol; c.fillText(cur, curX, baseY - nsz * 0.02); }
  c.textBaseline = "middle";
  c.restore();
}

/* ---- أزرار الطلب ---- */
function drawCtaStyled(c, fonts, plan, spec, e, pulse, fam) {
  const { P, rtl } = plan, W = plan.W > plan.H * 1.2 ? plan.H : plan.W, kind = plan.tpl.cta, b = spec.box;
  const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
  c.save(); c.translate(cx, cy); c.scale(e * pulse, e * pulse); c.translate(-cx, -cy);
  const lw = Math.max(2.5, W * 0.0035), fs = Math.min(W * 0.04, b.height * 0.46);
  const label = (box, col, al = "center") => drawText(c, fonts, { text: spec.text, size: fs, box, align: al }, col, { bold: true, maxLines: 1 });
  if (kind === "square" || kind === "bar") {
    c.shadowColor = "rgba(0,0,0,0.28)"; c.shadowBlur = W * 0.016; c.shadowOffsetY = W * 0.006;
    roundRectPath(c, b.left, b.top, b.width, b.height, b.height * 0.12); c.fillStyle = P.btnBg; c.fill(); c.shadowColor = "transparent";
    const gl = c.createLinearGradient(0, b.top, 0, b.top + b.height); gl.addColorStop(0, "rgba(255,255,255,0.18)"); gl.addColorStop(0.5, "rgba(255,255,255,0)"); gl.addColorStop(1, "rgba(0,0,0,0.1)");
    roundRectPath(c, b.left, b.top, b.width, b.height, b.height * 0.12); c.fillStyle = gl; c.fill();
    const ax = rtl ? b.left + b.height * 0.55 : b.left + b.width - b.height * 0.55;
    arrowGlyph(c, ax, cy, b.height * 0.17, rtl, P.btnText, lw);
    label({ left: b.left + b.height * 0.9, top: b.top, width: b.width - b.height * 1.8, height: b.height }, P.btnText);
  } else if (kind === "outline") {
    c.fillStyle = rgba(plan.set.dark ? "#000000" : "#FFFFFF", plan.set.dark ? 0.3 : 0.4); roundRectPath(c, b.left, b.top, b.width, b.height, b.height * 0.5); c.fill();
    c.lineWidth = lw; c.strokeStyle = P.accent; roundRectPath(c, b.left, b.top, b.width, b.height, b.height * 0.5); c.stroke();
    arrowGlyph(c, rtl ? b.left + b.height * 0.52 : b.left + b.width - b.height * 0.52, cy, b.height * 0.15, rtl, P.accent, lw);
    label({ left: b.left + b.height * 0.8, top: b.top, width: b.width - b.height * 1.6, height: b.height }, P.ink);
  } else if (kind === "link") { // نص + سهم + خط سفلي بلون الهوية
    const sz = Math.min(W * 0.042, b.height * 0.62);
    setFont(c, fonts, true, sz); c.direction = hasArabic(spec.text) ? "rtl" : "ltr";
    const tw = Math.min(b.width - sz * 1.4, c.measureText(spec.text).width), total = tw + sz * 1.2;
    const x0 = rtl ? b.left + b.width - total : b.left;
    const tx = rtl ? x0 + sz * 1.2 : x0;
    drawText(c, fonts, { text: spec.text, size: sz, box: { left: tx, top: b.top, width: tw + 2, height: b.height * 0.85 }, align: rtl ? "right" : "left" }, P.ink, { bold: true, maxLines: 1 });
    arrowGlyph(c, rtl ? x0 + sz * 0.4 : x0 + tw + sz * 0.8, b.top + b.height * 0.42, sz * 0.3, rtl, P.accent, lw);
    c.fillStyle = P.accent; c.fillRect(x0, b.top + b.height * 0.9, total, Math.max(3, W * 0.004));
  } else if (kind === "circle") { // دائرة سهم + تسمية
    const d = b.height, ccx = rtl ? b.left + b.width - d / 2 : b.left + d / 2;
    c.shadowColor = "rgba(0,0,0,0.28)"; c.shadowBlur = W * 0.014; c.shadowOffsetY = W * 0.005;
    c.fillStyle = P.btnBg; c.beginPath(); c.arc(ccx, cy, d / 2, 0, Math.PI * 2); c.fill(); c.shadowColor = "transparent";
    arrowGlyph(c, ccx, cy, d * 0.17, rtl, P.btnText, lw);
    label({ left: rtl ? b.left : b.left + d + b.height * 0.2, top: b.top, width: b.width - d - b.height * 0.2, height: b.height }, P.ink, rtl ? "right" : "left");
  }
  c.restore();
}

/* ---- التذييل: بيانات التواصل بدون شريط ثقيل ---- */
function drawFooterStyled(c, fonts, plan, e) {
  const { P, W, rtl, H } = plan, f = plan.footer, tp = plan.tpl;
  const { first, second } = f.rows; if (!first.length && !second.length) return;
  c.save(); c.globalAlpha *= e;
  const dark = plan.set.dark;
  const base = dark ? "#000000" : mix(plan.set.wall[1], "#FFFFFF", 0.4);
  const g = c.createLinearGradient(0, f.top - f.height * 0.3, 0, H); g.addColorStop(0, rgba(base, 0)); g.addColorStop(0.45, rgba(base, dark ? 0.6 : 0.55)); g.addColorStop(1, rgba(base, dark ? 0.85 : 0.8));
  c.fillStyle = g; c.fillRect(0, f.top - f.height * 0.3, W, H - f.top + f.height * 0.3);
  const fsz = W * (H > W * 1.1 ? 0.037 : 0.035);
  if (tp.footer === "rule") {
    c.fillStyle = rgba(P.accent, 0.9); c.fillRect(W * 0.06, f.top + f.height * 0.04, W * 0.88, Math.max(2, W * 0.0022));
    const colW = W * 0.42;
    const col = (rows, x, al) => rows.slice(0, 2).forEach((txt, i) => drawText(c, fonts, { text: txt, size: fsz, box: { left: x, top: f.top + f.height * (rows.length > 1 ? 0.14 + i * 0.4 : 0.32), width: colW, height: f.height * 0.36 }, align: al }, P.ink, { bold: true, maxLines: 1 }));
    col(first, rtl ? W * 0.94 - colW : W * 0.06, rtl ? "right" : "left");
    col(second, rtl ? W * 0.06 : W * 0.94 - colW, rtl ? "left" : "right");
  } else { // stack: سطران مركزيان، كل البيانات محفوظة
    const lines = [first.join("   •   "), second.join("   •   ")].filter(Boolean);
    const lh = f.height * (lines.length > 1 ? 0.4 : 0.6);
    lines.forEach((txt, i) => drawText(c, fonts, { text: txt, size: fsz * 0.96, box: { left: W * 0.04, top: f.top + f.height * (lines.length > 1 ? 0.1 + i * 0.42 : 0.2), width: W * 0.92, height: lh }, align: "center" }, P.ink, { bold: true, maxLines: 1 }));
  }
  c.restore();
}

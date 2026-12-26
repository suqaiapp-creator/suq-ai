/*
 * Zahla Creative Engine — محرك الوصفات.
 * الوصفة = بيانات + دوال طبقات (لا صورة جاهزة). المخرج يختار الوصفة من فئة المنتج، ثم يختار التكوين
 * من بين مرشّحين بمقياس: حجم المنتج، عدم تداخل النص معه، الهوامش. اللون والإضاءة يُشتقّان من لون المنتج.
 * يُنتج: poster(c) لصورة، وframe(c,T) لفيديو 15 ثانية (4 لقطات: افتتاح/عرض/تفصيل/ختام) بنفس الطبقات.
 */
import { reserveFor, drawInfo } from "./info.js";
import { setCanvasFactory, clamp, lerp, ease, prepProduct, productRect, drawProduct, bestDetail, FORMATS, kindOf, grainTile, overlayGrain, vignette } from "../identity/core.js";
import { RECIPES as BASE_RECIPES, recipeForGroup } from "./recipes.js";
import { DIRECTIONS } from "./directions.js";
const RECIPES = { ...BASE_RECIPES, ...DIRECTIONS };
import { rr } from "./fx.js";

/** تنقية حافة القص: يأكل بكسلاً واحداً من الألفا ثم يليّن 1px — يزيل الهالة البيضاء/الظل المتبقي دون لمس ألوان داخل المنتج */
export function refineCut(mk, img, { erode = 1, soft = 1 } = {}) {
  const w = img.width, h = img.height, c = mk(w, h), x = c.getContext("2d"); x.drawImage(img, 0, 0);
  const id = x.getImageData(0, 0, w, h), d = id.data, a0 = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) a0[i] = d[i * 4 + 3];
  let cur = a0;
  for (let k = 0; k < erode; k++) { const nx = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { const i = y * w + xx; let m = cur[i]; if (xx > 0 && cur[i - 1] < m) m = cur[i - 1]; if (xx < w - 1 && cur[i + 1] < m) m = cur[i + 1]; if (y > 0 && cur[i - w] < m) m = cur[i - w]; if (y < h - 1 && cur[i + w] < m) m = cur[i + w]; nx[i] = m; } cur = nx; }
  for (let k = 0; k < soft; k++) { const nx = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { const i = y * w + xx; let s = cur[i] * 4, n = 4; if (xx > 0) { s += cur[i - 1]; n++; } if (xx < w - 1) { s += cur[i + 1]; n++; } if (y > 0) { s += cur[i - w]; n++; } if (y < h - 1) { s += cur[i + w]; n++; } nx[i] = s / n; } cur = nx; }
  for (let i = 0; i < w * h; i++) d[i * 4 + 3] = Math.min(a0[i], cur[i]);
  x.putImageData(id, 0, 0); return c;
}

export { FORMATS, kindOf };
export const CAMPAIGN_SECONDS = 15;
export const SHOTS = [{ name: "open", dur: 3.6 }, { name: "hero", dur: 4.0 }, { name: "detail", dur: 3.8 }, { name: "close", dur: 3.6 }];
export const TRANS_DUR = 0.4;

const inter = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const area = (a) => Math.max(1, (a.x1 - a.x0) * (a.y1 - a.y0));

/** سمات المنتج التي يقرأ منها المخرج (حسابات محلية فقط) */
export function productTraits(P, an = {}) {
  const bw = (P.bb.x1 - P.bb.x0) * P.w, bh = (P.bb.y1 - P.bb.y0) * P.h;
  return { aspect: bw / bh, tall: bw / bh < 0.72, wide: bw / bh > 1.35, hue: an.hue ?? null, neutral: !!an.neutral, dark: !!an.dark, light: !!an.light, lum: an.luminance ?? 0.45, avgRgb: an.avgRgb || [128, 128, 128] };
}

/**
 * المخرج: يختار الوصفة (إن لم تُحدَّد) والتكوين الأمثل ويرجع خطة كاملة قابلة للفحص.
 * opts: { W,H, lang, title, sub, cta, detailLabel, group|recipe }
 */
/** طبيعة المنتج (تحدد التأثيرات داخل الوصفة): من اسم التاجر ثم من شكل المنتج */
export function natureOf(opts, t) {
  const s = `${opts.title || ""} ${opts.name || ""}`.toLowerCase();
  if (/shoe|sneaker|boot|nike|حذاء|جزمة|نايك/.test(s)) return "shoe"; if (/camera|lens|كاميرا|عدسة/.test(s)) return "optical"; if (/watch|ساعة/.test(s)) return "watch";
  if (/perfume|parfum|fragrance|عطر|بارفان|شانيل|chanel|daisy|ديزي/.test(s)) return "bottle"; if (/dessert|sweet|cake|حلو|حلى|كيك/.test(s)) return "bowl";
  return t.tall ? "bottle" : t.wide ? "device" : "object";
}
/** قاعدة عامة لحافة القص: تخفّف الهالة الفاتحة (حافة 1–2 بكسل فقط): لون الحافة يقترب من لون الداخل المجاور + شفافية أخفّ. لا يلمس داخل المنتج. */
export function defringe(P, { radius = 4, alphaK = 0.6, mix = 0.75 } = {}) {
  if (P._defringed) return P; const w = P.w, h = P.h, x = P.img.getContext("2d"), im = x.getImageData(0, 0, w, h), d = im.data, out = new Uint8ClampedArray(d);
  const A = (xx, yy) => (xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : d[(yy * w + xx) * 4 + 3]);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    const i = (y * w + xx) * 4, a = d[i + 3]; if (a === 0 || a > 250 && !(A(xx - 2, y) < 30 || A(xx + 2, y) < 30 || A(xx, y - 2) < 30 || A(xx, y + 2) < 30)) continue;
    let near = false; for (const [dx, dy] of dirs) if (A(xx + dx * 2, y + dy * 2) < 30) { near = true; break; } if (!near && a > 250) continue;
    let r = 0, g = 0, b = 0, n = 0; for (const [dx, dy] of dirs) for (const k of [radius, radius + 2]) { const sx = xx + dx * k, sy = y + dy * k; if (A(sx, sy) > 250) { const j = (sy * w + sx) * 4; r += d[j]; g += d[j + 1]; b += d[j + 2]; n++; } }
    if (!n) continue; out[i] = d[i] * (1 - mix) + (r / n) * mix; out[i + 1] = d[i + 1] * (1 - mix) + (g / n) * mix; out[i + 2] = d[i + 2] * (1 - mix) + (b / n) * mix; out[i + 3] = a * (a < 250 ? alphaK : 0.85);
  }
  im.data.set(out); x.putImageData(im, 0, 0); P._defringed = true; return P;
}
/** جودة القص (قاعدة عامة بلا نماذج): قص يلامس حدّ الصورة = منتج مبتور → يُنصح بتكوين الصورة الأصلية */
export function cutQuality(P) {
  const m = 0.008, b = P.bb, t = []; if (b.y0 <= m) t.push("top"); if (b.x0 <= m) t.push("left"); if (b.x1 >= 1 - m) t.push("right");
  return t.length ? { ok: false, reason: "cut touches image " + t.join("+") } : { ok: true };
}
/** نوع الارتكاز: flat = قاعدة عريضة مسطحة، point = يلامس السطح بنقطة (حذاء/كاميرا مائلة) → ظل طافٍ مدروس بدل «تعليق» */
export function restType(P) { const bw = P.bb.x1 - P.bb.x0; return P.base.w / bw >= 0.36 ? "flat" : "point"; }
export function direct(mk, P, an, opts) {
  const { W, H, lang = "ar" } = opts, kind = kindOf(W, H), ar = lang === "ar";
  const rid = opts.recipe || recipeForGroup(opts.group);
  const recipe = RECIPES[rid]; if (!recipe) throw new Error("no recipe for " + opts.group);
  const traits = productTraits(P, an), nature0 = opts.nature || natureOf(opts, traits), pal = recipe.palette(traits, opts.variant ?? 0, nature0, opts);
  const cv = mk(8, 8), cx = cv.getContext("2d");
  const bw = (P.bb.x1 - P.bb.x0) * P.w, bh = (P.bb.y1 - P.bb.y0) * P.h;
  const nature = opts.nature || natureOf(opts, traits), variant = opts.variant ?? 0;
  const res = reserveFor(opts, kind), lim = 1 - res - 0.02;
  // حجم المنتج حسب المقاس: سقف عرض للطولي/القصة حتى لا يملأ الإطار، وحجز أسفل الإطار لشريط الميزات/السعر
  const WCAP = { tall: 0.66, port: 0.74, sq: 0.8, land: 0.5 }[kind];
  const cands = recipe.layouts(kind, traits, variant).map((L) => (ar && L.side ? mirror(L, W) : L)).map((L) => {
    const dy = res ? Math.max(0, (L.cta?.y ?? 0.93) - (lim - 0.03)) : 0, lowText = L.text.y > 0.5;
    return { ...L, prod: { ...L.prod, maxW: Math.min(L.prod.maxW, WCAP), baseY: Math.min(L.prod.baseY, lim) - dy * (kind === "land" ? 0 : 0.9), maxH: dy ? Math.max(0.3, L.prod.maxH - dy) : L.prod.maxH },
      text: dy && lowText && kind !== "land" ? { ...L.text, y: L.text.y - dy } : L.text, ...(L.cta ? { cta: { ...L.cta, y: L.cta.y - dy } } : {}) };
  });
  const scored = cands.map((L) => {
    const fit = recipe.fitTitle(cx, opts.title, lang, { w: L.text.w * W, h: L.text.h * H }, W, variant);
    const tx = L.text.align === "center" ? L.text.x * W - fit.w / 2 : L.text.align === "left" ? L.text.x * W : L.text.x * W - fit.w;
    const tb = { x0: tx, x1: tx + fit.w, y0: L.text.y * H - fit.size, y1: L.text.y * H - fit.size + fit.h + fit.size * (opts.sub ? 1.95 : 0.75) };
    let ph = Math.min(L.prod.maxH * H, (L.prod.maxW * W * bh) / bw);
    const above = tb.y1 < L.prod.baseY * H * 0.6 && tb.x0 < W * 0.6 + 0 && (L.text.align === "center" || L.side === 0); // نص فوق المنتج: نُقلّص المنتج كي لا يغطيه
    if (above) ph = Math.min(ph, L.prod.baseY * H - tb.y1 - H * 0.06); // هامش أكبر: حركة الكاميرا تكبّر المنتج قليلاً أثناء اللقطة
    // قاعدة عامة: منتج عريض يأخذ عرضاً أكبر قليلاً؛ ومنتج صغير النسبة يُوسَّط عمودياً بين النص وزر الدعوة لتقليل الفراغ
    if (traits.wide && kind !== "land") ph = Math.max(ph, Math.min(L.prod.maxH * H * 1.15, (Math.min(0.93, L.prod.maxW * 1.25) * W * bh) / bw));
    let baseY = L.prod.baseY * H;
    if (ph / H < 0.42 && kind !== "land" && above) { const top = tb.y1 + H * 0.04, bot = (L.cta?.y ?? 0.93) * H - H * 0.09; if (bot - top > ph * 1.15) baseY = Math.min(baseY + H * 0.08, (top + bot) / 2 + ph / 2); }
    const R = placeProduct(P, { cx: L.prod.cx * W, baseY, h: ph }), pb = { x0: R.bx0, x1: R.bx1, y0: R.by0, y1: R.by1 };
    const overlap = inter(pb, tb) / area(tb), out = Math.max(0, -pb.x0, pb.x1 - W, -pb.y0, pb.y1 - H) / W, margin = Math.min(tb.x0, W - tb.x1, tb.y0) / W;
    const pm = Math.min(pb.x0, W - pb.x1) / W, score = (pb.y1 - pb.y0) / H * 1.0 - (pm < 0.05 ? (0.05 - pm) * 10 : 0) + (L.pref || 0) * 0.15 - overlap * 4 - out * 6 - (margin < 0.04 ? (0.04 - margin) * 8 : 0);
    return { L, R, fit, tb, score, overlap, margin, productHeightFrac: (pb.y1 - pb.y0) / H };
  }).sort((a, b) => b.score - a.score);
  return { recipe, rid, traits, pal, nature, variant, kind, lang, W, H, choice: scored[0], alternatives: scored.slice(1).map((s) => ({ id: s.L.id, score: +s.score.toFixed(3) })), opts };
}
/** تموضع المنتج: مركز صندوقه الأفقي عند cx (لا مركز قاعدته) كي لا يخرج منتج غير متماثل من الإطار */
export function placeProduct(P, { cx, baseY, h }) {
  const R = productRect(P, { cx, baseY, h }), dx = cx - (R.bx0 + R.bx1) / 2;
  return { ...R, x: R.x + dx, bx0: R.bx0 + dx, bx1: R.bx1 + dx };
}
function mirror(L, W) {
  const m = JSON.parse(JSON.stringify(L)); m.prod.cx = 1 - m.prod.cx; m.text.x = 1 - m.text.x; m.text.align = m.text.align === "left" ? "right" : m.text.align === "right" ? "left" : "center"; if (m.cta) m.cta.x = 1 - m.cta.x; m.side = -m.side; m.mirrored = true; return m;
}

/** يبني المشهد: طبقات ثابتة تُحضَّر مرة، ودوال رسم تعتمد الزمن */
/** منتج داكن: يزيل بقايا السطح الفاتح غير المشبع (طاولة/قماش) في أسفل القص فقط — لا يلمس أي بكسل في الأعلى */
export function trimGroundResidue(mk, img, bb) {
  const w = img.width, h = img.height, c = mk(w, h), x = c.getContext("2d"); x.drawImage(img, 0, 0);
  const id = x.getImageData(0, 0, w, h), d = id.data, y0 = Math.floor((bb.y1 - (bb.y1 - bb.y0) * 0.16) * h);
  let n = 0; for (let y = y0; y < h; y++) for (let xx = 0; xx < w; xx++) { const i = (y * w + xx) * 4; if (d[i + 3] === 0) continue; const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx / 255 > 0.5 && (mx - mn) / Math.max(1, mx) < 0.2) { d[i + 3] = 0; n++; } }
  x.putImageData(id, 0, 0); c.removed = n; return c;
}
export function createAd(mk, P0, an, opts) {
  setCanvasFactory(mk); // تمويه Canvas خالص (بدون ctx.filter) يحتاج مصنع الكانفس
  let src = P0.img; if (opts.refine !== false) { if (an?.dark || (an?.luminance ?? 1) < 0.3) src = trimGroundResidue(mk, src, P0.bb); src = refineCut(mk, src); }
  const P = opts.refine === false ? P0 : prepProduct(mk, src);
  if (opts.defringe !== false && (opts.recipe in DIRECTIONS)) defringe(P);
  const plan = direct(mk, P, an, opts), { recipe, pal, W, H, lang, kind, choice, traits } = plan, ar = lang === "ar";
  const { L, R, fit } = choice;
  const variant = plan.variant, nature = plan.nature, ctx = { lib: opts.lib, kit: opts.kit, original: opts.original, rest: restType(P), cutQ: cutQuality(P), mk, P, an, traits, pal, variant, nature, W, H, lang, ar, kind, L, R, fit, title: opts.title, sub: opts.sub || "", cta: opts.cta, detailLabel: opts.detailLabel, grain: grainTile(mk, 11), floorY: L.prod.baseY * H };
  R.rest = ctx.rest;
  const layers = recipe.layers(ctx);
  if (opts.recipe in DIRECTIONS && recipe.textBox && opts.textScrim !== false) { // قاعدة عامة للتباين: تظليل ناعم خلف النص عكس لونه
    const light = (recipe.textLum ?? 0.85) > 0.5, pi = layers.findIndex((l) => l.id === "product");
    layers.splice(pi < 0 ? layers.length : pi, 0, { id: "textscrim", depth: 1, draw: (c) => { const tb = recipe.textBox(ctx), cx = (tb.x0 + tb.x1) / 2, cy = (tb.y0 + tb.y1) / 2, rw = (tb.x1 - tb.x0) * 0.75 + W * 0.1, rh = (tb.y1 - tb.y0) * 0.9 + H * 0.05; c.save(); c.translate(cx, cy); c.scale(1, rh / rw); const g = c.createRadialGradient(0, 0, 0, 0, 0, rw); const col = light ? "0,0,0" : "255,255,255"; g.addColorStop(0, `rgba(${col},${light ? 0.5 : 0.3})`); g.addColorStop(0.6, `rgba(${col},${light ? 0.3 : 0.18})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.beginPath(); c.arc(0, 0, rw, 0, 6.2832); c.fill(); c.restore(); } });
  }
  const tile = ctx.grain;
  const detail = bestDetail(mk, P, { frac: 0.66, aspect: 1 });
  const toCanvas = (px, py) => [R.x + (px / P.w) * R.w, R.y + (py / P.h) * R.h];
  ctx.focusA = toCanvas(detail.x + detail.w / 2, detail.y + detail.h / 2);
  ctx.focusB = toCanvas(P.w * (P.bb.x0 + P.bb.x1) / 2, P.h * (P.bb.y0 + (P.bb.y1 - P.bb.y0) * 0.22));
  ctx.focusC = toCanvas(P.w * (P.bb.x0 + P.bb.x1) / 2, P.h * (P.bb.y0 + (P.bb.y1 - P.bb.y0) * 0.78));
  ctx.layers = layers;

  const cam = (c, depth, st) => { const z = 1 + (st.zoom - 1) * depth, ax = st.fx ?? R.x + R.w * 0.5, ay = st.fy ?? R.y + R.h * 0.55, tx = st.cx ?? ax, ty = st.cy ?? ay; c.translate(tx + st.dx * depth, ty + st.dy * depth); if (st.roll) c.rotate(st.roll * depth); c.scale(z, z); c.translate(-ax, -ay); };

  function drawProductStack(c, st) {
    drawProduct(c, P, R);
    const dk = 1 - clamp(st.reveal); if (dk > 0.01) { c.save(); c.globalAlpha = dk * 0.97; c.drawImage(P.sil, R.x, R.y, R.w, R.h); c.restore(); }
    recipe.onProduct?.(c, st, ctx);
  }
  function scene(c, st) {
    c.save(); c.fillStyle = "#000"; c.fillRect(0, 0, W, H); c.restore();
    for (const ly of layers) { if (ly.when && !ly.when(st)) continue; c.save(); cam(c, ly.depth ?? 1, st); if (ly.id === "product") { if (recipe.life !== false && opts.recipe in DIRECTIONS && st.t > 0) { const ph = st.t * 1.5, bx = R.x + R.w / 2, by = R.baseY; c.translate(bx, by + Math.sin(ph) * H * 0.008); c.rotate(Math.sin(ph * 0.63) * 0.012); c.translate(-bx, -by); } drawProductStack(c, st); } else ly.draw(c, st); c.restore(); }
    vignette(c, W, H, pal.vignette ?? 0.55, 0.42); overlayGrain(c, tile, W, H, 0.045);
    if (st.textA > 0.01) recipe.drawText(c, st, ctx);
    if (st.ctaA > 0.01 && opts.cta) recipe.drawCta(c, st, ctx);
    if (st.ctaA > 0.01) drawInfo(c, st, ctx, opts);
  }
  const base = { t: 1.4, zoom: 1, dx: 0, dy: 0, reveal: 1, light: 1, sweep: -1, textA: 1, ctaA: 1, pulse: 0, titleK: 1 };
  const poster = (c) => scene(c, { ...base, sweep: 0.5 });

  function detailShot(c, st) {
    c.fillStyle = "#000"; c.fillRect(0, 0, W, H);
    for (const ly of layers) if (ly.tags?.includes("bg")) { c.save(); cam(c, ly.depth ?? 0.4, { ...st, zoom: 1 + (st.zoom - 1) * 0.4, dx: 0, dy: 0 }); ly.draw(c, { ...st, light: 0.8 }); c.restore(); }
    recipe.drawDetail(c, st, ctx, detail);
    vignette(c, W, H, pal.vignette ?? 0.55, 0.42); overlayGrain(c, tile, W, H, 0.045);
  }

  // ---- سيناريو الفيديو: 4 لقطات مختلفة فعلاً (تأطير/كاميرا/لقطة ماكرو) تُعرَّف كبيانات في الوصفة لكل نسخة ----
  const mot0 = recipe.motion?.[variant] || recipe.motion?.[0];
  // مدد 5/10/15/30 ث: نختار/نكرّر لقطات الوصفة (اللقطة المعكوسة = حركة كاميرا مختلفة) دون تحريك صورة ثابتة
  const reverse = (S, nm) => ({ ...S, name: nm, reveal: false, text: () => 1, cta: undefined, cam: (u, c, T) => S.cam(1 - u, c, T) });
  const pool = [...mot0.shots, ...(mot0.extra || [])], byName = (n) => pool.find((S) => S.name === n) || (n === "macro" ? pool.find((S) => S.name === "detail") : n === "detail" ? pool.find((S) => S.name === "macro") : null);
  const PROF = { 5: [["open", 1.6], ["detail", 1.4], ["close", 2.0]], 10: [["open", 2], ["hero", 2.4], ["detail", 1.8], ["macro", 1.8], ["close", 2]], 15: [["open", 2.5], ["hero", 2.8], ["detail", 2.2], ["macro", 2.2], ["hero2", 2.2], ["close", 3.1]], 30: [["open", 4], ["hero", 4.5], ["detail", 2.5], ["macro", 2.5], ["hero2", 3], ["detail2", 2.5], ["macro2", 2.5], ["hero3", 3.5], ["close", 5]] };
  let planShots, dur, trans = mot0.trans;
  const want = opts.duration || 15;
  if ((want === 15 && !(opts.recipe in DIRECTIONS)) || !PROF[want]) { planShots = mot0.shots; dur = mot0.durs || SHOTS.map((s) => s.dur); }
  else { planShots = []; dur = []; for (const [n, d] of PROF[want]) { let S = byName(n.replace(/\d$/, "")) || reverse(byName("hero") || planShots[0] || mot0.shots[0], n); if (/\d$/.test(n)) S = reverse(S, n); planShots.push(S); dur.push(d); } trans = planShots.slice(1).map((_, i) => mot0.trans[i % mot0.trans.length]); }
  const mot = { shots: planShots, trans };
  const mkSt = (T, u, o) => ({ ...base, t: T, u, ...o });
  const shots = mot.shots.map((S, i) => ({ name: S.name, dur: dur[i], draw: (c, u, T) => {
    const cm = { ...(S.cam(u, ctx, T) || {}) };
    if (!(S.macro ?? /^(macro|detail)/.test(S.name)) && S.type !== "panel") { // قاعدة عامة: لقطات غير الماكرو لا تقصّ المنتج أثناء التقريب
      delete cm.fx; delete cm.fy; delete cm.cx; delete cm.cy;
      if (cm.zoom > 1) { const m = W * 0.03, ax = R.x + R.w * 0.5, ay = R.y + R.h * 0.55, lim = Math.min((ax - m) / Math.max(1, ax - R.bx0), (W - m - ax) / Math.max(1, R.bx1 - ax), (ay - m) / Math.max(1, ay - R.by0), (H - m - ay) / Math.max(1, R.by1 - ay)); cm.zoom = Math.min(cm.zoom, Math.max(1, lim)); }
      if (cm.dx) { const z = cm.zoom || 1, ax = R.x + R.w * 0.5, m = W * 0.03, lo = m - ax - (R.bx0 - ax) * z, hi = W - m - ax - (R.bx1 - ax) * z; cm.dx = Math.max(Math.min(lo, 0), Math.min(cm.dx, Math.max(hi, 0))); if (hi < lo) cm.dx = 0; }
    }
    if (S.type === "panel") return detailShot(c, mkSt(T, u, { zoom: 1 + 0.08 * u, ...cm }));
    scene(c, mkSt(T, u, { reveal: S.reveal ? ease.inOut(clamp((u - 0.1) / 0.6)) : 1, light: S.reveal ? ease.out(clamp(u / 0.5)) : 1, textA: S.text ? S.text(u) : 0, ctaA: S.cta ? S.cta(u) : 0, sweep: S.sweep ? S.sweep(u) : -1, pulse: Math.sin(T * 5) * 0.5 + 0.5, ...cm }));
  } }));
  const bounds = []; let acc = 0; for (const s of shots) { acc += s.dur; bounds.push(acc); }
  const total = acc, td = TRANS_DUR; let bufA = null, bufB = null;
  function transition(c, k, b, T) {
    const kind = mot.trans[b] || "cross", A = shots[b], B = shots[b + 1], e = ease.inOut(k);
    if (kind === "dip") { (k < 0.5 ? A : B).draw(c, k < 0.5 ? 1 : 0, T); recipe.transition(c, k, ctx, b); return; }
    bufA ||= mk(W, H); bufB ||= mk(W, H); A.draw(bufA.getContext("2d"), 1, T); B.draw(bufB.getContext("2d"), 0, T);
    c.save();
    if (kind === "slide") { const dx = e * W; c.drawImage(bufA, -dx, 0); c.drawImage(bufB, W - dx, 0); }
    else if (kind === "zoom") { c.globalAlpha = 1; c.drawImage(bufB, 0, 0); const z = 1 + e * 0.35; c.globalAlpha = 1 - e; c.translate(W / 2, H / 2); c.scale(z, z); c.drawImage(bufA, -W / 2, -H / 2); }
    else if (kind === "wipe") { const x = e * (W * 1.3) - W * 0.15, sk = H * 0.18; c.drawImage(bufA, 0, 0); c.save(); c.beginPath(); c.moveTo(0, 0); c.lineTo(x + sk, 0); c.lineTo(x - sk, H); c.lineTo(0, H); c.closePath(); c.clip(); c.drawImage(bufB, 0, 0); c.restore(); const col = ctx.pal.c1 || ctx.pal.accent || ctx.pal.amber || "255,220,160", g = c.createLinearGradient(x - W * 0.08, 0, x + W * 0.08, 0); g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(0.5, `rgba(${col},0.85)`); g.addColorStop(1, `rgba(${col},0)`); c.globalCompositeOperation = "lighter"; c.fillStyle = g; c.beginPath(); c.moveTo(x - W * 0.08 + sk, 0); c.lineTo(x + W * 0.08 + sk, 0); c.lineTo(x + W * 0.08 - sk, H); c.lineTo(x - W * 0.08 - sk, H); c.closePath(); c.fill(); }
    else { c.drawImage(bufA, 0, 0); c.globalAlpha = e; c.drawImage(bufB, 0, 0); }
    c.restore();
  }
  function frame(c, T) {
    let i = shots.findIndex((s, k) => T < bounds[k]); if (i < 0) i = shots.length - 1;
    for (let b = 0; b < shots.length - 1; b++) { const k = (T - (bounds[b] - td / 2)) / td; if (k >= 0 && k <= 1) { transition(c, k, b, T); return; } }
    const s = shots[i], start = i ? bounds[i - 1] : 0; s.draw(c, clamp((T - start) / s.dur), T);
  }
  const voiceSlots = shots.map((s, i) => ({ shot: s.name, start: +(i ? bounds[i - 1] : 0).toFixed(2), dur: s.dur }));

  // فحص جودة تلقائي بسيط: تباين النص مع الخلفية (بدون المنتج)، وتداخل النص مع المنتج
  function qa() {
    const cv = mk(Math.round(W / 4), Math.round(H / 4)), x = cv.getContext("2d");
    x.scale(0.25, 0.25); x.fillStyle = "#000"; x.fillRect(0, 0, W, H);
    for (const ly of layers) if (ly.id !== "product" && !ly.noQa) { x.save(); cam(x, ly.depth ?? 1, base); ly.draw(x, base); x.restore(); }
    const tb = recipe.textBox(ctx), d = x.getImageData(Math.max(0, tb.x0 / 4 | 0), Math.max(0, tb.y0 / 4 | 0), Math.max(1, (tb.x1 - tb.x0) / 4 | 0), Math.max(1, (tb.y1 - tb.y0) / 4 | 0)).data;
    let s = 0, n = 0; for (let i = 0; i < d.length; i += 4) { s += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; n++; }
    const bgLum = s / Math.max(1, n), textLum = recipe.textLum ?? 0.85, contrast = (Math.max(bgLum, textLum) + 0.05) / (Math.min(bgLum, textLum) + 0.05);
    return { textBgLum: +bgLum.toFixed(3), textContrast: +contrast.toFixed(2), textOverlapWithProduct: +choice.overlap.toFixed(3), productHeightFrac: +choice.productHeightFrac.toFixed(3), margin: +choice.margin.toFixed(3), layout: L.id, mirrored: !!L.mirrored, recipe: plan.rid };
  }
  return { plan, poster, frame, shots, bounds, total, voiceSlots, qa, scene, base, ctx };
}

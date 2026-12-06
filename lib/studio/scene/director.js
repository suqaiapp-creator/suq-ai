import { rng, hashStr, clamp, mix, R, overlapArea, area, contrast } from "./util";
import { FORMATS } from "../themes";
import { detectGroup, GROUPS } from "../styles";
import { contactRows } from "../layouts";
import { curatedPalette, derivedPalette, ensureReadable } from "./palette";

/*
 * المدير الإبداعي البرمجي: يتخذ قرارات التصميم كما يفعل مصمم محترف — الأسلوب، اللوحة اللونية، البيئة، الإضاءة،
 * التكوين، حجم المنتج وموضعه، توزيع النصوص — ثم يقيّم التكوين ويعدّله قبل الإخراج.
 * لا شيء هنا يستدعي خدمة خارجية: كل شيء قواعد وخوارزميات.
 */
const RECIPES = {
  fragrance:   { envs: ["luxury", "podium", "marble"], comps: ["podium_center", "giant_type", "circle_stage"], fx: ["sparkles", "beams"], mood: "dark", gloss: true },
  jewelry:     { envs: ["luxury", "glass", "marble"],  comps: ["circle_stage", "podium_center", "hero_bottom"], fx: ["sparkles"], mood: "dark", gloss: true },
  electronics: { envs: ["tech", "metal", "podium"],    comps: ["side_split", "giant_type", "hero_bottom"], fx: ["beams"], mood: "dark", gloss: true },
  food:        { envs: ["wood", "studio", "blobs"],    comps: ["giant_type", "circle_stage", "hero_bottom"], fx: ["bokeh", "dust"], mood: "warm" },
  fashion:     { envs: ["geometric", "studio", "marble"], comps: ["giant_type", "side_split", "hero_bottom"], fx: [], mood: "light" },
  beauty:      { envs: ["blobs", "marble", "glass"],   comps: ["circle_stage", "podium_center", "side_split"], fx: ["bokeh"], mood: "light", gloss: true },
  home:        { envs: ["wood", "studio", "marble"],   comps: ["side_split", "podium_center", "hero_bottom"], fx: ["dust"], mood: "light" },
  sports:      { envs: ["geometric", "tech", "studio"], comps: ["giant_type", "hero_bottom", "side_split"], fx: ["beams"], mood: "dark" },
  kids:        { envs: ["geometric", "blobs"],         comps: ["circle_stage", "giant_type", "hero_bottom"], fx: ["bokeh"], mood: "light" },
  general:     { envs: ["studio", "podium", "marble", "geometric"], comps: ["podium_center", "circle_stage", "giant_type", "hero_bottom"], fx: ["bokeh"], mood: "any" },
};

const hasArabic = (t) => /[؀-ۿ]/.test(t || "");
const int = Math.round;

/* ---------------- اختيار اللوحة اللونية ---------------- */
function choosePalette({ analysis, group, recipe, rand, variant }) {
  const lum = analysis?.luminance ?? 0.5;
  let mood = recipe.mood === "dark" ? "dark" : recipe.mood === "light" ? "light" : recipe.mood === "warm" ? "light" : (lum < 0.45 ? "light" : "dark");
  // تباين المنتج: داكن ← خلفية فاتحة، فاتح جداً ← خلفية داكنة
  if (analysis?.dark && mood === "dark" && group !== "fragrance" && group !== "electronics") mood = "light";
  if (analysis?.light && mood === "light") mood = "dark";
  if (analysis?.dark && group === "electronics") mood = "dark"; // منتج داكن على أرضية تقنية مضيئة (إضاءة حواف)
  // التنويع: التصميم الثالث قد يعكس المزاج إن لم يكن المنتج متطرفاً
  if (variant === 2 && lum > 0.3 && lum < 0.72) mood = mood === "dark" ? "light" : "dark";

  let P;
  const g = GROUPS.find((x) => x.id === group);
  if (analysis && !analysis.neutral && analysis.hue != null && group !== "fragrance" && group !== "jewelry") {
    const off = [180, 30, 210][variant % 3];
    P = derivedPalette({ hue: analysis.hue + off, mood, warm: group === "food" });
    if (group === "food") P.accent = mix(P.accent, "#FF7A2F", 0.4);
  } else {
    const list = (g?.palettes || ["night", "clean", "sand", "ocean"]).filter((id) => {
      const d = curatedPalette(id).dark;
      return mood === "any" || (mood === "dark") === d;
    });
    const pool = list.length ? list : (mood === "dark" ? ["night", "gold", "ocean", "emerald"] : ["clean", "sand", "rose", "sunny"]);
    P = curatedPalette(pool[(variant + rand.int(0, 3)) % pool.length]);
  }
  return ensureReadable(P);
}

/* ---------------- النصوص ---------------- */
function estLines(text, size, width) {
  const per = Math.max(1, Math.floor(width / (size * 0.56)));
  const words = String(text || "").split(/\s+/).filter(Boolean);
  let lines = 1, cur = 0;
  for (const w of words) {
    const add = (cur ? 1 : 0) + w.length;
    if (cur + add > per && cur) { lines++; cur = w.length; } else cur += add;
  }
  return lines;
}

function fitTitle(text, width, maxH, startSize, minSize) {
  let size = startSize;
  while (size > minSize) {
    const lines = estLines(text, size, width);
    if (lines <= 2 && lines * size * 1.28 <= maxH) return { size, lines };
    size -= 2;
  }
  return { size: minSize, lines: Math.min(2, estLines(text, minSize, width)) };
}

/* ---------------- بناء الخطة لتكوين معيّن ---------------- */
function build({ language = "ar", W, H, story, rtl, copy, hasContact, comp, analysis, productSize, rand, env, P, mode }) {
  const S = W;
  const safeTop = story ? int(S * 0.17) : 0;
  const safeBottom = story ? int(S * 0.13) : 0;
  const fh = hasContact ? int(S * (story || H > W ? 0.15 : 0.13)) : 0;
  const ft = H - safeBottom - fh;
  const btnH = int(S * 0.095);
  const hasRow = !!(copy.price || copy.cta);
  const features = (copy.features || []).filter(Boolean).slice(0, 3);
  const showFeatures = features.length && comp !== "side_split";
  const chipH = int(S * 0.06);
  const btnCy = int(ft - S * 0.07 - btnH / 2 + btnH / 2);
  const rowTop = hasRow ? btnCy - btnH / 2 : ft - S * 0.02;
  const chipCy = int(rowTop - S * 0.04 - chipH / 2);
  const bottomBlock = showFeatures ? chipCy - chipH / 2 : rowTop;
  const brandY = int(safeTop + S * 0.035);
  const brandBox = R(int(S * 0.2), brandY, int(S * 0.6), int(S * 0.056));
  const startAlign = rtl ? "right" : "left";
  const plan = { text: {}, product: {}, env: { ...env }, pod: null, disc: null, circle: null, giant: null, notes: [] };
  plan.layout = { safeTop, safeBottom, fh, ft, btnH, btnCy, rowTop, chipCy, chipH, showFeatures, features, bottomBlock, hasRow };
  plan.text.brand = copy.shopName ? { text: copy.shopName, box: brandBox, size: S * 0.04 } : null;

  const pw = productSize?.width || 1, ph = productSize?.height || 1;
  const fitProduct = (maxW, maxH) => { const sc = Math.min(maxW / pw, maxH / ph); return { dw: int(pw * sc), dh: int(ph * sc) }; };
  const title = copy.title || "";
  const sub = copy.subtitle || "";

  const titleReserve = (size0, width) => { const l = Math.min(2, Math.max(1, estLines(title, size0, width))); return int(l * size0 * 1.28 + (sub ? S * 0.057 : 0) + S * 0.035); };
  const setTitleBlock = ({ left, width, top, maxH, align, size0, subSize = S * 0.036, subMax = 2 }) => {
    const ft2 = fitTitle(title, width, maxH, size0, S * 0.04);
    const th = int(ft2.lines * ft2.size * 1.28);
    plan.text.title = { text: title, box: R(left, top, width, th), size: ft2.size, align, lines: ft2.lines };
    let bottom = top + th;
    if (sub && bottom + subSize * 1.6 < top + maxH + S * 0.02) {
      const sl = Math.min(subMax, estLines(sub, subSize, width));
      const sh = int(sl * subSize * 1.35);
      plan.text.sub = { text: sub, box: R(left, bottom + int(S * 0.008), width, sh), size: subSize, align, lines: sl };
      bottom += sh + int(S * 0.008);
    }
    return bottom;
  };

  const rowBoxes = (leftAlign = false, anchorX = null) => {
    const priceW = copy.price ? int(clamp(copy.price.length * S * 0.032 + S * 0.09, S * 0.22, S * 0.36)) : 0;
    const gap = int(S * 0.03);
    const ctaW = copy.cta ? int(copy.price ? S * 0.9 - priceW - gap : S * 0.5) : 0;
    const rowW = priceW + ctaW + (priceW && ctaW ? gap : 0);
    let x = int((W - rowW) / 2);
    const items = [];
    if (priceW) items.push(["price", priceW]);
    if (ctaW) items.push(["cta", ctaW]);
    const order = rtl ? items.slice().reverse() : items;
    const out = {};
    for (const [k, w] of order) { out[k] = R(x, btnCy - btnH / 2, w, btnH); x += w + gap; }
    return out;
  };

  const discount = copy.discount ? { text: copy.discount } : null;
  const setDiscount = (x, y, d) => { if (discount) plan.text.discount = { text: copy.discount, box: R(int(x), int(y), int(d), int(d)) }; };

  const place = { cx: W / 2, baseY: 0, dw: 0, dh: 0, rot: 0, float: 0 };
  const rects = {}; // مناطق ممنوع تداخل المنتج معها

  if (comp === "podium_center") {
    const top = safeTop + int(S * 0.1);
    const bottomT = setTitleBlock({ left: int(S * 0.06), width: int(S * 0.88), top, maxH: int(S * 0.2), align: "center", size0: S * (H > W * 1.1 ? 0.068 : 0.06) });
    const stageTop = bottomT + int(S * 0.025), stageBot = bottomBlock - int(S * 0.02);
    const stageH = stageBot - stageTop;
    const podH = clamp(int(stageH * 0.17), int(S * 0.06), int(S * 0.15));
    const podW = int(Math.min(S * 0.6, stageH * 0.85));
    const { dw, dh } = fitProduct(int(podW * 1.12), stageH - podH - int(S * 0.02));
    const ry = podW * 0.12;
    const topY = stageBot - podH - ry;
    plan.pod = { cx: W / 2, topY, w: Math.max(podW, int(dw * 1.15)), h: podH };
    Object.assign(place, { cx: W / 2, baseY: int(topY + ry * 0.12), dw, dh });
    plan.env.horizon = int(topY + podH * 0.55);
    plan.env.ground = "podium";
    setDiscount(rtl ? S * 0.06 : W - S * 0.06 - S * 0.18, stageTop + S * 0.02, S * 0.18);
  } else if (comp === "giant_type") {
    const stageTop = brandY + int(S * 0.075);
    const titleTop = bottomBlock - titleReserve(S * 0.062, S * 0.88);
    const bottomT = setTitleBlock({ left: int(S * 0.06), width: int(S * 0.88), top: titleTop, maxH: int(S * 0.17), align: "center", size0: S * 0.062 });
    const stageBot = titleTop - int(S * 0.015);
    const stageH = stageBot - stageTop;
    const { dw, dh } = fitProduct(int(S * 0.76), int(stageH * 0.96));
    Object.assign(place, { cx: W / 2, baseY: stageBot - int(S * 0.01), dw, dh });
    plan.env.horizon = int(stageBot - dh * 0.1);
    plan.env.ground = "floor";
    const words = title.split(/\s+/).filter(Boolean);
    const word = (words.sort((a, b) => b.length - a.length)[0] || title).slice(0, 14);
    const gs = S * (hasArabic(word) ? 0.44 : 0.36) * clamp(7 / Math.max(5, word.length), 0.45, 1.1);
    plan.giant = { text: hasArabic(word) ? word : word.toUpperCase(), cx: W / 2, cy: stageTop + stageH * 0.42, size: gs, alpha: P.dark ? 0.1 : 0.09, width: int(S * 0.95) };
    setDiscount(rtl ? S * 0.06 : W - S * 0.06 - S * 0.18, stageTop + S * 0.03, S * 0.18);
  } else if (comp === "circle_stage") {
    const top = safeTop + int(S * 0.1);
    const titleTop = bottomBlock - titleReserve(S * 0.06, S * 0.88);
    const bottomT = setTitleBlock({ left: int(S * 0.06), width: int(S * 0.88), top: titleTop, maxH: int(S * 0.18), align: "center", size0: S * 0.06 });
    const stageTop = top, stageBot = titleTop - int(S * 0.02);
    const stageH = stageBot - stageTop;
    const r0 = Math.min(S * 0.38, stageH * 0.5);
    const { dw, dh } = fitProduct(int(r0 * 1.5), int(stageH * 0.88));
    const cyc = stageTop + stageH * 0.5;
    plan.circle = { cx: W / 2, cy: int(cyc), r: int(r0) };
    Object.assign(place, { cx: W / 2, baseY: int(Math.min(stageBot - S * 0.03, cyc + dh * 0.5)), dw, dh });
    plan.env.horizon = int(place.baseY - dh * 0.04);
    plan.env.ground = "floor";
    setDiscount(rtl ? S * 0.07 : W - S * 0.07 - S * 0.18, stageTop + S * 0.02, S * 0.18);
  } else if (comp === "side_split") {
    const colW = int(S * 0.43);
    const prodLeft = rtl ? int(S * 0.04) : int(W - S * 0.04 - S * 0.5);
    const textLeft = rtl ? int(W - S * 0.06 - colW) : int(S * 0.06);
    const top = safeTop + int(S * 0.13);
    const stageBot = ft - int(S * 0.03);
    const stageH = stageBot - top;
    const { dw, dh } = fitProduct(int(S * 0.5), int(stageH * 0.9));
    Object.assign(place, { cx: int(prodLeft + S * 0.25), baseY: int(top + stageH * 0.5 + dh / 2), dw, dh });
    plan.env.horizon = int(place.baseY - dh * 0.06);
    plan.env.ground = "floor";
    const bt = setTitleBlock({ left: textLeft, width: colW, top: top + int(stageH * 0.08), maxH: int(stageH * 0.34), align: startAlign, size0: S * 0.064, subSize: S * 0.036, subMax: 3 });
    // الميزات كقائمة
    let y = bt + int(S * 0.025);
    plan.text.featuresList = [];
    for (const f of features.slice(0, 3)) { plan.text.featuresList.push({ text: f, box: R(textLeft, y, colW, int(S * 0.05)), size: S * 0.034, align: startAlign }); y += int(S * 0.06); }
    // السعر والزر عمودياً
    const pr = copy.price ? R(textLeft, int(Math.max(y + S * 0.02, stageBot - S * 0.215)), int(colW * 0.7), btnH) : null;
    const cb = copy.cta ? R(textLeft, int((pr ? pr.top + btnH + S * 0.02 : stageBot - btnH - S * 0.02)), colW, btnH) : null;
    plan.text.priceBox = pr; plan.text.ctaBox = cb;
    plan.sideColumn = { left: textLeft, width: colW };
    setDiscount(rtl ? prodLeft + S * 0.02 : prodLeft + S * 0.5 - S * 0.2, top, S * 0.17);
  } else { // hero_bottom
    const top = safeTop + int(S * 0.1);
    const tw = int(S * 0.88);
    const bottomT = setTitleBlock({ left: int(S * 0.06), width: tw, top, maxH: int(S * 0.22), align: startAlign, size0: S * 0.07 });
    const stageTop = bottomT + int(S * 0.02), stageBot = bottomBlock - int(S * 0.055);
    const stageH = stageBot - stageTop;
    const { dw, dh } = fitProduct(int(S * 0.82), int(stageH * 0.98));
    Object.assign(place, { cx: W / 2, baseY: stageBot - int(S * 0.01), dw, dh });
    plan.env.horizon = int(stageBot - dh * 0.13);
    plan.env.ground = "floor";
    setDiscount(rtl ? S * 0.06 : W - S * 0.06 - S * 0.18, stageTop + S * 0.01, S * 0.18);
  }

  // الميزات الأفقية + صف السعر/الزر + التذييل (لكل التكوينات ما عدا side_split)
  if (comp !== "side_split") {
    if (showFeatures) {
      const gap = int(S * 0.02), cw = int((S * 0.9 - gap * (features.length - 1)) / features.length);
      plan.text.features = features.map((f, i) => ({
        text: f, size: S * 0.032,
        box: R(rtl ? int(S * 0.95 - cw - i * (cw + gap)) : int(S * 0.05 + i * (cw + gap)), int(chipCy - chipH / 2), cw, chipH),
      }));
    }
    const rb = rowBoxes();
    plan.text.priceBox = rb.price || null; plan.text.ctaBox = rb.cta || null;
  }
  plan.text.price = copy.price && plan.text.priceBox ? { text: copy.price, box: plan.text.priceBox } : null;
  plan.text.cta = copy.cta && plan.text.ctaBox ? { text: copy.cta, box: plan.text.ctaBox } : null;
  if (hasContact) plan.footer = { top: ft, height: fh, rows: contactRows(copy, language) };

  // مدى المنتج الإضافي: إمالة خفيفة للتكوينات الحرة فقط (لا تُمال المنتجات الواقفة على منصة)
  plan.product = { ...place, rot: 0, float: 0, mode };
  plan.comp = comp;
  return plan;
}

/* ---------------- مراجعة التكوين (Creative Director review) ---------------- */
function review(plan, W, H) {
  const notes = [];
  let score = 100;
  const p = plan.product;
  const prodRect = R(p.cx - p.dw / 2, p.baseY - p.dh, p.dw, p.dh);
  const textRects = [];
  const t = plan.text;
  for (const k of ["title", "sub", "price", "cta", "discount"]) if (t[k]?.box) textRects.push([k, t[k].box]);
  (t.features || []).forEach((f, i) => textRects.push(["feature" + i, f.box]));
  (t.featuresList || []).forEach((f, i) => textRects.push(["featureL" + i, f.box]));
  if (t.brand?.box) textRects.push(["brand", t.brand.box]);
  // 1) تداخل المنتج مع النصوص (الخصم مسموح له بالتداخل الطفيف مع زاوية المنتج)
  for (const [k, r] of textRects) {
    const o = overlapArea(prodRect, r);
    if (!o) continue;
    const frac = o / area(r);
    if (k === "discount" && frac < 0.35) continue;
    score -= Math.min(30, frac * 60); notes.push(`overlap:${k}:${frac.toFixed(2)}`);
  }
  // 2) تداخل النصوص مع بعضها
  for (let i = 0; i < textRects.length; i++) for (let j = i + 1; j < textRects.length; j++) {
    const [ka, a] = textRects[i], [kb, b] = textRects[j];
    if ((ka === "discount" || kb === "discount")) continue;
    const o = overlapArea(a, b);
    if (o > 0 && o / Math.min(area(a), area(b)) > 0.05) { score -= 12; notes.push(`textclash:${ka}/${kb}`); }
  }
  // 3) داخل الحدود
  for (const [k, r] of [["product", prodRect], ...textRects]) {
    if (r.left < -1 || r.top < -1 || r.left + r.width > W + 1 || r.top + r.height > H + 1) { score -= 15; notes.push(`bounds:${k}`); }
  }
  // 4) حضور المنتج: بين 14% و 55% من مساحة اللوحة (وإلا صغير/ضخم)
  const ratio = area(prodRect) / (W * H);
  if (ratio < 0.12) { score -= 14; notes.push("product_small"); }
  if (ratio > 0.55) { score -= 10; notes.push("product_large"); }
  // 5) حجم الخط الأدنى للعنوان
  if (t.title && t.title.size < W * 0.042) { score -= 8; notes.push("title_small"); }
  // 6) تباين العنوان
  const bg = mix(plan.P.bg[0], plan.P.bg[1], 0.5);
  if (contrast(plan.P.ink, bg) < 4) { score -= 10; notes.push("low_contrast"); }
  return { score: Math.max(0, Math.round(score)), notes, ratio: Number(ratio.toFixed(3)) };
}

/* ---------------- الواجهة الرئيسية ---------------- */
export const COMPOSITIONS = ["podium_center", "giant_type", "circle_stage", "side_split", "hero_bottom"];

export function createPlan({
  product = {}, analysis = null, copy, format = "1:1", language = "ar", seed = 1, variant = 0, productSize = null,
  hasContact = false, request = {}, mode = "cut",
}) {
  const dims = FORMATS[format] || FORMATS["1:1"];
  const W = dims.width, H = dims.height;
  const story = H > W * 1.7;
  const rtl = language !== "en";
  const groupId = detectGroup({ category: product.category, name: product.name, description: product.description })?.id || "general";
  const recipe = RECIPES[groupId] || RECIPES.general;
  const baseSeed = (seed >>> 0) + variant * 7919;
  const rand = rng(baseSeed ^ hashStr(product.id || product.name || "x"));

  // التكوين: من وصفة الفئة بالتناوب حسب النسخة (3 نسخ = 3 تكوينات مختلفة)
  let comps = recipe.comps.filter((c) => !(story && c === "side_split"));
  if (!comps.length) comps = ["podium_center"];
  const base = rng((seed >>> 0) ^ hashStr(product.id || product.name || "x")); // ثابت عبر النسخ ليتنوع التكوين فعلاً
  const startC = base.int(0, comps.length - 1);
  const envStart = base.int(0, recipe.envs.length - 1);
  const candidates = [];
  const tries = 3;
  for (let k = 0; k < tries; k++) {
    const comp = request.composition && COMPOSITIONS.includes(request.composition) ? request.composition : comps[(startC + variant) % comps.length];
    const envType = request.env || recipe.envs[(envStart + variant + k) % recipe.envs.length];
    const P = choosePalette({ analysis, group: groupId, recipe, rand, variant: variant + k });
    const lightX = rand() > 0.5 ? 0.3 : 0.7;
    const env = { type: comp === "podium_center" && (envType === "studio" || envType === "geometric" || envType === "blobs") ? "podium" : (comp !== "podium_center" && envType === "podium" ? "studio" : envType), seed: baseSeed + k * 131, light: { x: lightX }, glossy: !!recipe.gloss || ["podium", "marble", "glass", "tech", "luxury", "metal"].includes(envType), woodTone: group2wood(groupId, rand) };
    const plan = build({ language, W, H, story, rtl, copy, hasContact, comp, analysis, productSize, rand, env, P, mode });
    plan.P = P;
    // تعديلات مدير إبداعي: لا منصة فوق بيئة بسيطة تجعل المنتج معلقاً؛ البيئات المسطحة تحصل على قرص أرضي
    if (plan.env.ground === "floor" && ["geometric", "blobs", "glass"].includes(env.type)) plan.env.ground = "disc";
    if (plan.env.ground === "disc") { plan.product.baseY -= int(plan.product.dw * 0.025); plan.disc = { cx: plan.product.cx, cy: plan.product.baseY + int(plan.product.dw * 0.012), w: int(Math.max(plan.product.dw * 1.05, W * 0.3)) }; }
    const rv = review(plan, W, H);
    // إصلاح تلقائي: إذا كان المشهد مزدحماً نتخلص من العناصر الأقل أهمية ثم نعيد التقييم
    let guard = 0, cur = rv;
    while (cur.score < 85 && guard++ < 3) {
      if (plan.text.sub && cur.notes.some((n) => n.startsWith("overlap:sub") || n.startsWith("textclash:sub") || n.includes("sub"))) { plan.text.sub = null; plan.notes.push("drop_sub"); }
      else if (plan.text.features?.length && cur.notes.some((n) => n.includes("feature"))) { plan.text.features = []; plan.layout.showFeatures = false; plan.notes.push("drop_features"); }
      else if (cur.notes.some((n) => n.startsWith("overlap:"))) { const f = 0.93; plan.product.dw = int(plan.product.dw * f); plan.product.dh = int(plan.product.dh * f); plan.notes.push("shrink_product"); }
      else break;
      cur = review(plan, W, H);
    }
    plan.qa = { score: cur.score, notes: cur.notes.concat(plan.notes), ratio: cur.ratio };
    candidates.push(plan);
  }
  candidates.sort((a, b) => b.qa.score - a.qa.score);
  const best = candidates[0];

  // اللمسات النهائية: ضوء، مؤثرات، شفافية وكاشف الانعكاس
  best.seed = baseSeed;
  best.v = 1;
  best.W = W; best.H = H; best.format = format; best.rtl = rtl; best.language = language; best.group = groupId;
  best.fx = (recipe.fx || []).slice(0, 2);
  if (best.env.type === "luxury" && !best.fx.includes("sparkles")) best.fx = ["sparkles", ...best.fx].slice(0, 2);
  best.reflect = best.env.glossy && best.env.ground !== "disc" ? 0.28 : 0;
  best.footerRows = hasContact ? undefined : undefined;
  return best;
}

function group2wood(group, rand) {
  const tones = group === "food" ? ["#9a6232", "#7b4a24", "#b27a46"] : ["#8a6a48", "#b08d62", "#6e5238"];
  return tones[rand.int(0, tones.length - 1)];
}

/* 3 تصاميم مختلفة فعلياً للمنتج نفسه */
export function createVariants(args, n = 3) {
  return Array.from({ length: n }, (_, i) => createPlan({ ...args, variant: i }));
}

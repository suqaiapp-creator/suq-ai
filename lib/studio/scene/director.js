import { rng, hashStr, clamp, mix, R, overlapArea, area, contrast, rgba } from "./util";
import { FORMATS } from "../themes";
import { detectGroup, GROUPS } from "../styles";
import { contactRows } from "../layouts";
import { curatedPalette, derivedPalette, ensureReadable } from "./palette";
import { pedestalGeometry } from "./studio";
import { SCENES, rankScenes } from "./scenes";

/*
 * المدير الإبداعي البرمجي — فلسفة «استوديو تصوير حقيقي»:
 * يختار مجموعة تصوير (خلفية متصلة / سطح بمنظور / إضاءة منخفضة دراماتيكية) + خامة + إضاءة رئيسية + تكوين،
 * ثم يوزّع النصوص بشبكة بصرية ويقيّم النتيجة (تداخل، فراغات، حضور المنتج) ويصلحها تلقائياً.
 * لا دوائر ولا أشكال زخرفية، ولا أي خدمة خارجية: قواعد وخوارزميات فقط.
 */
const S_ = (kind, material, mood, extra = {}) => ({ kind, material, mood, ...extra });
const RECIPES = {
  fragrance:   { sets: [S_("lowkey", "gloss", "dark", { ped: "cyl" }), S_("surface", "marble", "dark", { ped: "box" }), S_("sweep", "paper", "dark", { ped: "cyl" }), S_("surface", "marble", "light", { ped: "cyl" })] },
  jewelry:     { sets: [S_("lowkey", "gloss", "dark"), S_("surface", "marble", "dark", { ped: "box" }), S_("sweep", "paper", "light", { ped: "cyl" })] },
  electronics: { sets: [S_("lowkey", "gloss", "dark", { ped: "box" }), S_("surface", "concrete", "dark"), S_("surface", "metal", "dark"), S_("sweep", "paper", "light")] },
  food:        { sets: [S_("surface", "wood", "light", { gobo: 1 }), S_("surface", "marble", "light", { gobo: 1 }), S_("sweep", "paper", "light"), S_("surface", "wood", "dark")] },
  fashion:     { sets: [S_("sweep", "paper", "light"), S_("surface", "concrete", "light", { gobo: 1 }), S_("sweep", "paper", "dark"), S_("surface", "wood", "light")] },
  beauty:      { sets: [S_("sweep", "paper", "light", { ped: "cyl" }), S_("surface", "marble", "light", { ped: "box", gobo: 1 }), S_("lowkey", "gloss", "dark", { ped: "cyl" })] },
  home:        { sets: [S_("surface", "wood", "light", { gobo: 1 }), S_("sweep", "paper", "light"), S_("surface", "concrete", "light")] },
  sports:      { sets: [S_("lowkey", "gloss", "dark"), S_("surface", "concrete", "dark"), S_("sweep", "paper", "dark")] },
  kids:        { sets: [S_("sweep", "paper", "light"), S_("surface", "wood", "light", { gobo: 1 }), S_("sweep", "paper", "light")] },
  general:     { sets: [S_("sweep", "paper", "light"), S_("surface", "marble", "light", { gobo: 1 }), S_("lowkey", "gloss", "dark"), S_("surface", "wood", "light"), S_("surface", "concrete", "dark")] },
};

const hasArabic = (t) => /[؀-ۿ]/.test(t || "");
const int = Math.round;

/* ---------------- اختيار اللوحة اللونية ---------------- */
function choosePalette({ analysis, group, tmpl, rand, variant }) {
  if (tmpl.scene) return { P: ensureReadable(curatedPalette(tmpl.scene.ui)), mood: tmpl.scene.mood };
  const lum = analysis?.luminance ?? 0.5;
  let mood = tmpl.mood;
  // تباين المنتج: داكن على خلفية داكنة يضيع (إلا مع إضاءة الحواف في الإضاءة المنخفضة) — فاتح جداً على فاتحة يضيع أيضاً
  if (analysis?.dark && mood === "dark" && tmpl.kind !== "lowkey") mood = "light";
  if (analysis?.light && mood === "light" && tmpl.kind !== "sweep") mood = "dark";
  let P;
  const g = GROUPS.find((x) => x.id === group);
  if (analysis && !analysis.neutral && analysis.hue != null && group !== "fragrance" && group !== "jewelry") {
    const off = [180, 30, 210][variant % 3];
    P = derivedPalette({ hue: analysis.hue + off, mood, warm: group === "food" });
    if (group === "food") P.accent = mix(P.accent, "#FF7A2F", 0.4);
  } else {
    const list = (g?.palettes || ["night", "clean", "sand", "ocean"]).filter((id) => (mood === "dark") === curatedPalette(id).dark);
    const pool = list.length ? list : (mood === "dark" ? ["night", "gold", "ocean", "emerald"] : ["clean", "sand", "rose", "sunny"]);
    P = curatedPalette(pool[(variant + rand.int(0, 3)) % pool.length]);
  }
  return { P: ensureReadable(P), mood };
}

/* ---------------- مجموعة التصوير (الخلفية + الخامة + الإضاءة) ---------------- */
function buildSet({ tmpl, mood, P, rand, seed, group, lightX }) {
  const dark = mood === "dark";
  const set = { kind: tmpl.kind, material: tmpl.material, dark, light: { x: lightX }, seed, accent: P.accent, gobo: tmpl.gobo && !dark ? 0.9 : 0 };
  const neutral = (c, k) => mix(c, dark ? "#101114" : "#8a8a8d", k);
  if (tmpl.kind === "sweep") {
    set.wall = dark ? [mix(P.bg[0], "#000000", 0.1), mix(P.bg[1], "#000000", 0.25)] : [mix(P.bg[0], "#FFFFFF", 0.08), mix(P.bg[1], "#000000", 0.04)];
    set.floor = dark ? [mix(P.bg[1], "#000000", 0.1), mix(P.bg[1], "#000000", 0.45)] : [mix(P.bg[1], "#FFFFFF", 0.1), mix(P.bg[1], "#000000", 0.12)];
    set.tone = set.floor[0];
  } else if (tmpl.kind === "lowkey") {
    set.wall = [mix(P.bg[0], "#000000", 0.35), mix(P.bg[1], "#000000", 0.55)];
    set.floor = [mix(P.bg[1], "#000000", 0.5), "#030304"];
    set.tone = "#0c0d11"; set.material = "gloss";
  } else {
    // سطح بمنظور: الجدار خافت (خارج التركيز)، والسطح له خامة حقيقية
    set.wall = dark ? [neutral(mix(P.bg[0], "#000000", 0.2), 0.2), neutral(mix(P.bg[1], "#000000", 0.35), 0.2)] : [mix(P.bg[0], "#FFFFFF", 0.12), mix(P.bg[1], "#FFFFFF", 0.02)];
    const woodTone = group === "food" ? ["#a06a38", "#8a5a2e", "#b88350"] : ["#9b7a54", "#b99a70", "#80603f"];
    set.tone = { marble: dark ? "#24252b" : mix("#ECE9E4", P.bg[0], 0.12), wood: dark ? mix(woodTone[rand.int(0, 2)], "#000000", 0.45) : woodTone[rand.int(0, 2)], concrete: dark ? "#3a3b3f" : "#a9a8a4", metal: dark ? "#3c4047" : "#a4a9b1" }[tmpl.material] || "#999";
    set.vein = dark ? "#c7ccd8" : "#7d828c";
    set.floor = [set.tone, set.tone];
  }
  if (tmpl.scene) { // مشهد من المكتبة: ألوان وخامات وإضاءة المشهد نفسه (هوية ثابتة) مع بقاء الظلال والانعكاس حقيقيين
    const sc = tmpl.scene, c = sc.colors;
    set.sceneId = sc.id; set.wall = c.wall.slice(); set.floor = c.floor.slice(); set.tone = c.tone; set.vein = c.vein; set.accent = c.accent;
    set.keyColor = c.key; set.dark = sc.mood === "dark"; set.material = sc.material; set.kind = sc.kind;
    set.wallStyle = sc.wall; set.goboType = sc.gobo; set.pedMat = sc.pedMat; set.gobo = sc.gobo === "none" ? 0 : sc.gobo === "leaf" ? 0.95 : sc.gobo === "blinds" ? 0.9 : 0.6;
    set.look = sc.look; set.sceneReflect = sc.reflect; set.ped = sc.ped || undefined;
    set.light = { x: sc.light.x, h: sc.light.h };
  }
  set.glossy = ["marble", "gloss", "metal"].includes(set.material) || (set.material === "paper" && dark);
  set.reflect = tmpl.scene ? tmpl.scene.reflect : ({ gloss: 0.42, marble: 0.3, metal: 0.2, wood: 0.1, concrete: 0, paper: dark ? 0.1 : 0 }[set.material] ?? 0);
  set.keyColor = dark ? mix(P.accent, "#FFFFFF", 0.62) : "#FFFFFF";
  set.grade = dark ? ["#ffd9ae", "#7f93ff"] : ["#fff0d8", "#cfdcff"];
  set.horizon = 0;
  return set;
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
function build({ language = "ar", W, H, story, rtl, copy, hasContact, comp, analysis, productSize, set, P, mode }) {
  const S = W > H * 1.2 ? H : W; // أفقي (16:9): المقاييس على الارتفاع حتى لا تتضخم النصوص ويكبر المنتج
  const safeTop = story ? int(S * 0.17) : 0;
  const landscape = W > H * 1.2;
  const safeBottom = story ? int(S * 0.13) : landscape ? int(S * 0.045) : 0;
  const fh = hasContact ? int(S * (story || H > W ? 0.13 : 0.105)) : 0;
  const ft = H - safeBottom - fh;
  const btnH = int(S * 0.1);
  const hasRow = !!(copy.price || copy.cta);
  const features = (copy.features || []).filter(Boolean).slice(0, 3);
  const showFeatures = features.length && comp !== "split";
  const chipH = int(S * 0.062);
  const btnCy = int(ft - S * 0.058);
  const oldExtra = copy.oldPrice && copy.price ? int(btnH * 0.3) : 0; // بطاقة السعر أطول عند وجود سعر قديم: نرفع الصف ومعه شرائح المزايا
  const rowTop = hasRow ? btnCy - btnH / 2 - oldExtra : ft - S * 0.02;
  const chipCy = int(rowTop - S * 0.025 - chipH / 2);
  const bottomBlock = showFeatures ? chipCy - chipH / 2 : rowTop;
  const brandY = int(safeTop + S * 0.035);
  const brandBox = R(int(S * 0.2), brandY, int(S * 0.6), int(S * 0.056));
  const startAlign = rtl ? "right" : "left";
  const plan = { text: {}, product: {}, set: { ...set }, ped: null, notes: [], overlapOK: [] };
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

  const rowBoxes = () => {
    const priceW = copy.price ? int(clamp(copy.price.length * S * 0.04 + S * 0.1, S * 0.28, S * 0.42)) : 0;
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
  if (copy.oldPrice && copy.price) plan.text.oldPrice = { text: copy.oldPrice };
  const setDiscount = (x, y, d) => { if (discount) plan.text.discount = { text: copy.discount, box: R(int(x), int(y), int(d), int(d)) }; };
  const place = { cx: W / 2, baseY: 0, dw: 0, dh: 0, rot: 0, float: 0 };
  const clampH = (v) => clamp(int(v), int(H * 0.3), int(H * 0.8));
  const pedKind = set.ped;

  // مساحة المسرح التي يشغلها المنتج (+ منصة إن وُجدت) — تُملأ بالكامل: لا فراغات
  const stageWithProduct = ({ stageTop, stageBot, maxW, cx = W / 2, floorMargin }) => {
    const stageH = stageBot - stageTop;
    if (pedKind) {
      const podH = clamp(int(stageH * 0.13), int(S * 0.05), int(S * 0.11));
      const { dw, dh } = fitProduct(int(maxW), stageH - podH - int(S * 0.02));
      const pedW = int(clamp(dw * 1.3, S * 0.3, S * 0.7));
      const ped = { kind: pedKind, cx, w: pedW, h: podH, topY: stageBot - podH, tone: set.dark ? mix(P.bg[1], "#FFFFFF", 0.12) : mix(P.bg[1], "#FFFFFF", 0.35) };
      plan.ped = ped;
      const g = pedestalGeometry(ped);
      Object.assign(place, { cx, baseY: int(g.baseY), dw, dh });
      plan.set.horizon = clampH(ped.topY + podH * 0.35);
    } else {
      const { dw, dh } = fitProduct(int(maxW), stageH - floorMargin);
      Object.assign(place, { cx, baseY: int(stageBot - floorMargin), dw, dh });
      plan.set.horizon = clampH(place.baseY - dh * (set.kind === "surface" ? 0.4 : 0.5));
    }
  };

  if (comp === "hero") {
    const top = safeTop + int(S * 0.1);
    const bottomT = setTitleBlock({ left: int(S * 0.06), width: int(S * 0.88), top, maxH: int(S * 0.2), align: "center", size0: S * (H > W * 1.1 ? 0.068 : 0.06) });
    const stageTop = bottomT + int(S * 0.005), stageBot = bottomBlock - int(S * 0.01);
    stageWithProduct({ stageTop, stageBot, maxW: S * 0.9, floorMargin: int(S * 0.035) });
    setDiscount(rtl ? S * 0.05 : W - S * 0.05 - S * 0.21, stageTop + S * 0.01, S * 0.21);
  } else if (comp === "behind") {
    const tw = int(S * 0.92), top = brandY + int(S * 0.065);
    const f = fitTitle(title, tw, S * 0.22, S * (H > W * 1.1 ? 0.125 : 0.105), S * 0.07);
    const th = int(f.lines * f.size * 1.2);
    plan.text.title = { text: title, box: R(int(S * 0.04), top, tw, th), size: f.size, align: "center", lines: f.lines, behind: true, bold: true };
    plan.overlapOK.push("title");
    let bb = bottomBlock;
    if (sub) {
      const subSize = S * 0.036, sl = Math.min(2, estLines(sub, subSize, S * 0.84)), sh = int(sl * subSize * 1.35);
      plan.text.sub = { text: sub, box: R(int(S * 0.08), bottomBlock - sh - int(S * 0.012), int(S * 0.84), sh), size: subSize, align: "center", lines: sl };
      bb = bottomBlock - sh - int(S * 0.02);
    }
    const stageTop = top + int(th * 0.45), stageBot = bb - int(S * 0.012);
    stageWithProduct({ stageTop, stageBot, maxW: S * 0.9, floorMargin: int(S * 0.035) });
    setDiscount(rtl ? S * 0.04 : W - S * 0.04 - S * 0.21, top + th + S * 0.02, S * 0.21);
  } else { // split
    const colW = landscape ? int(W * 0.36) : int(S * 0.4);
    const prodSide = rtl ? "left" : "right";
    const prodCx = landscape ? int(prodSide === "left" ? W * 0.27 : W * 0.73) : prodSide === "left" ? int(S * 0.03 + S * 0.23) : int(W - S * 0.03 - S * 0.23);
    const textLeft = landscape ? (rtl ? int(W - W * 0.07 - colW) : int(W * 0.07)) : rtl ? int(W - S * 0.06 - colW) : int(S * 0.06);
    const top = safeTop + int(S * 0.12);
    const stageBot = ft - int(S * 0.03);
    const stageH = stageBot - top;
    const { dw, dh } = fitProduct(landscape ? int(W * 0.42) : int(S * 0.44), int(stageH * 0.92));
    const baseY = int(Math.min(stageBot - S * 0.06, top + (stageH + dh) / 2));
    Object.assign(place, { cx: prodCx, baseY, dw, dh });
    plan.set.horizon = clampH(baseY - dh * 0.42);
    const bt = setTitleBlock({ left: textLeft, width: colW, top: top + int(stageH * 0.06), maxH: int(stageH * 0.34), align: startAlign, size0: S * 0.074, subSize: S * 0.04, subMax: 3 });
    let y = bt + int(S * 0.025);
    plan.text.featuresList = [];
    for (const f of features.slice(0, 3)) { plan.text.featuresList.push({ text: f, box: R(textLeft, y, colW, int(S * 0.055)), size: S * 0.04, align: startAlign }); y += int(S * 0.066); }
    const hasOldP = !!(copy.oldPrice && copy.price), prH = hasOldP ? int(btnH * 1.3) : btnH; // مع سعر قديم: بطاقة أطول ليكون السطران مقروءين
    const pr = copy.price ? R(textLeft, int(Math.max(y + S * 0.02, stageBot - S * 0.215 - (prH - btnH))), int(colW * 0.7), prH) : null;
    const cb = copy.cta ? R(textLeft, int((pr ? pr.top + prH + S * 0.02 : stageBot - btnH - S * 0.02)), colW, btnH) : null;
    plan.text.priceBox = pr; plan.text.ctaBox = cb;
    plan.sideColumn = { left: textLeft, width: colW, side: rtl ? "right" : "left" };
    setDiscount(prodSide === "left" ? prodCx - S * 0.22 : prodCx + S * 0.05, top, S * 0.17);
  }

  if (comp !== "split") {
    if (showFeatures) {
      const gap = int(S * 0.02), cw = int((S * 0.9 - gap * (features.length - 1)) / features.length);
      plan.text.features = features.map((f, i) => ({
        text: f, size: S * 0.036,
        box: R(rtl ? int(S * 0.95 - cw - i * (cw + gap)) : int(S * 0.05 + i * (cw + gap)), int(chipCy - chipH / 2), cw, chipH),
      }));
    }
    const rb = rowBoxes();
    if (rb.price && copy.oldPrice) { const ex = int(btnH * 0.3); rb.price = R(rb.price.left, rb.price.top - ex, rb.price.width, rb.price.height + ex); }
    plan.text.priceBox = rb.price || null; plan.text.ctaBox = rb.cta || null;
  }
  plan.text.price = copy.price && plan.text.priceBox ? { text: copy.price, box: plan.text.priceBox } : null;
  plan.text.cta = copy.cta && plan.text.ctaBox ? { text: copy.cta, box: plan.text.ctaBox } : null;
  if (hasContact) plan.footer = { top: ft, height: fh, rows: contactRows(copy, language) };

  if (landscape && comp !== "split") { // الكتلة المركزية بعرض الارتفاع: نوسّطها أفقياً (السعر والزر موسّطان أصلاً)
    const ox = int((W - S) / 2), mv = (o) => { if (o?.box) o.box = { ...o.box, left: o.box.left + ox }; };
    ["brand", "title", "sub", "discount"].forEach((k) => mv(plan.text[k]));
    (plan.text.features || []).forEach(mv);
    if (plan.text.title?.box) plan.text.title.box.left = Math.min(plan.text.title.box.left, plan.text.title.box.left);
  }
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
  for (const [k, r] of textRects) {
    const o = overlapArea(prodRect, r);
    if (!o) continue;
    const frac = o / area(r);
    if (k === "discount" && frac < 0.35) continue;
    if (plan.overlapOK.includes(k)) { if (frac > 0.55) { score -= Math.min(25, (frac - 0.55) * 80); notes.push(`hidden:${k}:${frac.toFixed(2)}`); } continue; }
    score -= Math.min(30, frac * 60); notes.push(`overlap:${k}:${frac.toFixed(2)}`);
  }
  for (let i = 0; i < textRects.length; i++) for (let j = i + 1; j < textRects.length; j++) {
    const [ka, a] = textRects[i], [kb, b] = textRects[j];
    if (ka === "discount" || kb === "discount") continue;
    const o = overlapArea(a, b);
    if (o > 0 && o / Math.min(area(a), area(b)) > 0.05) { score -= 12; notes.push(`textclash:${ka}/${kb}`); }
  }
  for (const [k, r] of [["product", prodRect], ...textRects]) {
    if (r.left < -1 || r.top < -1 || r.left + r.width > W + 1 || r.top + r.height > H + 1) { score -= 15; notes.push(`bounds:${k}`); }
  }
  const ratio = area(prodRect) / (W * H);
  if (ratio < 0.12) { score -= 14; notes.push("product_small"); }
  if (ratio > 0.58) { score -= 10; notes.push("product_large"); }
  if (t.title && t.title.size < W * 0.042) { score -= 8; notes.push("title_small"); }
  // فراغات كبيرة: أكبر مسافة رأسية غير مشغولة بين العناصر (وسط اللوحة)
  if (plan.comp !== "split") {
    const iv = [];
    for (const [, r] of textRects) iv.push([r.top, r.top + r.height]);
    iv.push([prodRect.top, plan.ped ? plan.ped.topY + plan.ped.h : prodRect.top + prodRect.height]);
    if (plan.footer) iv.push([plan.footer.top, H]);
    iv.sort((a, b) => a[0] - b[0]);
    let maxGap = 0, end = iv[0][1];
    for (const [a, b] of iv.slice(1)) { maxGap = Math.max(maxGap, a - end); end = Math.max(end, b); }
    if (maxGap > W * 0.11) { score -= Math.min(15, (maxGap - W * 0.11) / W * 100); notes.push(`gap:${(maxGap / W).toFixed(2)}`); }
  }
  return { score: Math.max(0, Math.round(score)), notes, ratio: Number(ratio.toFixed(3)) };
}

/* ---------------- الواجهة الرئيسية ---------------- */
export const COMPOSITIONS = ["hero", "behind", "split"];

export function createPlan({
  product = {}, analysis = null, copy, format = "1:1", language = "ar", seed = 1, variant = 0, productSize = null,
  hasContact = false, request = {}, mode = "cut",
}) {
  const dims = FORMATS[format] || FORMATS["1:1"];
  const W = dims.width, H = dims.height;
  if (W > H * 1.2 && !request.composition) request = { ...request, composition: "split" }; // الأفقي: عمودان (نص + منتج كبير) أفضل من كتلة مركزية صغيرة
  const story = H > W * 1.7;
  const rtl = language !== "en";
  const groupId = detectGroup({ category: product.category, name: product.name, description: product.description })?.id || "general";
  const recipe = RECIPES[groupId] || RECIPES.general;
  const baseSeed = (seed >>> 0) + variant * 7919;
  const rand = rng(baseSeed ^ hashStr(product.id || product.name || "x"));
  const base = rng((seed >>> 0) ^ hashStr(product.id || product.name || "x")); // ثابت عبر النسخ ليتنوع التصميم فعلاً

  const comps = COMPOSITIONS.filter((c) => !(story && c === "split"));
  // اختيار المشهد: يدوي (request.scene) أو تلقائي حسب فئة المنتج/لونه/وجود خصم؛ النسخ (variant) تنتقل بين المشاهد المناسبة
  const order = rankScenes({ group: groupId, name: product.name, category: product.category, requested: request.scene, analysis, hasDiscount: !!copy?.discount });
  const manual = !!(request.scene && SCENES[request.scene]);
  const sc = SCENES[manual ? request.scene : order[variant % Math.min(order.length, 3)]];
  const scComps = sc.comp.filter((c) => comps.includes(c));
  const candidates = [];
  for (let k = 0; k < 3; k++) {
    let comp = request.composition && COMPOSITIONS.includes(request.composition) ? request.composition : (scComps.length ? scComps : comps)[(variant + k) % (scComps.length ? scComps : comps).length];
    const tmpl = { kind: sc.kind, material: sc.material, mood: sc.mood, ped: sc.ped || undefined, gobo: sc.gobo !== "none" ? 1 : 0, scene: sc };
    const { P, mood } = choosePalette({ analysis, group: groupId, tmpl, rand, variant: variant + k });
    const lightX = rand() > 0.5 ? 0.28 : 0.72;
    const set = buildSet({ tmpl, mood, P, rand, seed: baseSeed + k * 131, group: groupId, lightX });
    if (tmpl.ped && comp !== "split") set.ped = tmpl.ped; else set.ped = undefined;
    let plan = build({ language, W, H, story, rtl, copy, hasContact, comp, analysis, productSize, set, P, mode });
    // العنوان خلف المنتج يحتاج أن يبقى مقروءاً على جانبيه: إن كان المنتج عريضاً مقارنة بعرض العنوان نستخدم التكوين المركزي
    if (comp === "behind" && plan.text.title) {
      const tw = (plan.text.title.text || "").length * plan.text.title.size * 0.5;
      if (plan.product.dw > tw * 0.42) { comp = "hero"; plan = build({ language, W, H, story, rtl, copy, hasContact, comp, analysis, productSize, set, P, mode }); }
    }
    // الحبر يُحسب على لون الجدار الفعلي خلف النص
    const wallMid = comp === "split" ? mix(set.wall[1], set.tone || set.floor[0], 0.5) : mix(set.wall[0], set.wall[1], 0.4);
    plan.P = ensureReadable({ ...P, bg: [wallMid, wallMid] });
    plan.P.dark = set.dark;
    const rv = review(plan, W, H);
    let guard = 0, cur = rv;
    while (cur.score < 85 && guard++ < 3) {
      if (plan.text.sub && cur.notes.some((n) => n.includes("sub"))) { plan.text.sub = null; plan.notes.push("drop_sub"); }
      else if (plan.text.features?.length && cur.notes.some((n) => n.includes("feature"))) { plan.text.features = []; plan.layout.showFeatures = false; plan.notes.push("drop_features"); }
      else if (cur.notes.some((n) => n.startsWith("overlap:") || n.startsWith("hidden:"))) { const f = 0.93; plan.product.dw = int(plan.product.dw * f); plan.product.dh = int(plan.product.dh * f); plan.notes.push("shrink_product"); }
      else break;
      cur = review(plan, W, H);
    }
    plan.qa = { score: cur.score, notes: cur.notes.concat(plan.notes), ratio: cur.ratio };
    candidates.push(plan);
  }
  candidates.sort((a, b) => b.qa.score - a.qa.score);
  const best = candidates[0];
  best.seed = baseSeed;
  best.v = 2;
  best.W = W; best.H = H; best.format = format; best.rtl = rtl; best.language = language; best.group = groupId;
  // أسلوب واجهة مختلف لكل تصميم: شكل الأزرار، نبرة السعر، وتبديل مكان السعر والزر
  const UIS = [{ r: 0.5, price: "accent", swap: false }, { r: 0.22, price: "light", swap: true }, { r: 0.08, price: "ink", swap: false }];
  best.ui = UIS[(variant + (baseSeed % 2)) % 3];
  const tb = best.text;
  if (best.ui.swap && tb.price?.box && tb.cta?.box && Math.abs(tb.price.box.top - tb.cta.box.top) < 4) {
    const a = tb.price.box, b = tb.cta.box; const L = Math.min(a.left, b.left), Rt = Math.max(a.left + a.width, b.left + b.width); const aWasLeft = a.left <= b.left; if (aWasLeft) { a.left = Rt - a.width; b.left = L; } else { a.left = L; b.left = Rt - b.width; }
  }
  best.reflect = best.set.reflect;
  best.sceneId = best.set.sceneId || null;
  best.base = analysis?.base || { w: 0.6, cx: 0, gap: 0 };
  best.focus = { cx: best.product.cx, baseY: best.product.baseY };
  return best;
}

/* 3 تصاميم مختلفة فعلياً للمنتج نفسه */
export function createVariants(args, n = 3) {
  return Array.from({ length: n }, (_, i) => createPlan({ ...args, variant: i }));
}

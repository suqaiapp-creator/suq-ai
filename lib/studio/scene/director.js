import { rng, hashStr, clamp, mix, R, overlapArea, area, contrast, rgba } from "./util";
import { FORMATS } from "../themes";
import { detectGroup, GROUPS } from "../styles";
import { contactRows } from "../layouts";
import { rankTemplates, getTemplate } from "./templates";
import { curatedPalette, customPalette, derivedPalette, ensureReadable } from "./palette";
import { motionFor } from "./motion";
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
  if (tmpl.scene) return { P: ensureReadable(tmpl.scene.uiP ? customPalette(tmpl.scene.uiP, tmpl.scene.id) : curatedPalette(tmpl.scene.ui)), mood: tmpl.scene.mood };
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
function build({ language = "ar", W, H, story, rtl, copy, hasContact, comp, analysis, productSize, set, P, mode, tpl = null }) {
  const S = W > H * 1.2 ? H : W; // أفقي (16:9): المقاييس على الارتفاع حتى لا تتضخم النصوص ويكبر المنتج
  const safeTop = story ? int(S * 0.17) : 0;
  const landscape = W > H * 1.2;
  const safeBottom = story ? int(S * 0.13) : landscape ? int(S * 0.045) : 0;
  const fh = hasContact ? int(S * (story || H > W ? 0.13 : 0.105)) : 0;
  const ft = H - safeBottom - fh;
  const btnH = int(S * 0.088); // أزرار وأسعار أنحف: المنتج هو البطل البصري
  const hasRow = !!(copy.price || copy.cta);
  const features = (copy.features || []).filter(Boolean).slice(0, 3);
  let showFeatures = features.length && comp !== "split";
  let forceInline = false; // قالب بشرائح ضاقت مساحته: نحوّلها لسطر واحد بدل حذفها
  const chipH = int(S * 0.062);
  const btnCy = int(ft - S * 0.058);
  const oldExtra = copy.oldPrice && copy.price ? int(btnH * 0.3) : 0; // بطاقة السعر أطول عند وجود سعر قديم: نرفع الصف ومعه شرائح المزايا
  const rowTop = hasRow ? btnCy - btnH / 2 - oldExtra : ft - S * 0.02;
  const chipCy = int(rowTop - S * 0.025 - chipH / 2);
  // المنتج هو البطل: إن ضاق المسرح بسبب شرائح المزايا (<42% من الارتفاع) نُسقطها ونعيد المساحة للمنتج
  if (showFeatures && (!tpl || tpl.feat === "chips") && !story && comp !== "split" && (chipCy - chipH / 2) - (safeTop + S * 0.3) < H * 0.42) { if (tpl) forceInline = true; else { showFeatures = false; var chipsDropped = true; } }
  const bottomBlock = showFeatures ? chipCy - chipH / 2 : rowTop;
  const brandY = int(safeTop + S * 0.035);
  const brandBox = R(int(S * 0.2), brandY, int(S * 0.6), int(S * 0.056));
  const startAlign = rtl ? "right" : "left";
  const plan = { text: {}, product: {}, set: { ...set }, ped: null, notes: [], overlapOK: [] };
  plan.layout = { safeTop, safeBottom, fh, ft, btnH, btnCy, rowTop, chipCy, chipH, showFeatures, features, bottomBlock, hasRow };
  // ----- قوالب M2: أنماط عناصر الإعلان + دوال مساعدة للتكوينات الجديدة -----
  const style = { price: tpl?.price || "pill", cta: tpl?.cta || "pill", feat: forceInline ? "inline" : tpl?.feat || "chips" };
  plan.dropped = typeof chipsDropped !== "undefined" && chipsDropped ? ["features"] : [];
  plan.decor = {};
  const CUSTOM = ["editorial", "minimal", "card", "cinema"].includes(comp);
  const ctaDims = () => ({
    h: style.cta === "link" ? int(S * 0.058) : int(btnH * 0.88),
    w: style.cta === "link" ? int(S * 0.38) : style.cta === "circle" ? int(S * 0.42) : style.cta === "bar" ? int(S * 0.8) : int(S * 0.42),
  });
  const priceDims = () => {
    const base = int(btnH * 0.92);
    return { w: copy.price ? int(clamp(copy.price.length * S * 0.045 + S * 0.1, S * 0.3, S * 0.46)) : 0, h: copy.oldPrice && copy.price ? int(base * 1.32) : base };
  };
  const featInline = (left, top, width, align) => {
    if (!features.length) return 0;
    plan.text.featuresInline = { text: features.join("   •   "), box: R(left, top, width, int(S * 0.05)), size: S * 0.034, align };
    return int(S * 0.05);
  };
  const featList = (left, top, width, maxBottom, align) => {
    plan.text.featuresList = []; let y = top;
    for (const f of features) {
      if (y + int(S * 0.055) > maxBottom) { if (!plan.dropped.includes("features")) plan.dropped.push("features"); break; }
      plan.text.featuresList.push({ text: f, box: R(left, y, width, int(S * 0.055)), size: S * 0.038, align, n: plan.text.featuresList.length + 1 });
      y += int(S * 0.068);
    }
    return y - top;
  };
  // صف السعر والزر: "ends" = السعر عند بداية القراءة والزر عند نهايتها؛ "center" = متجاوران في الوسط
  const layoutRow = ({ top, h, L, fullW, mode: rm = "ends" }) => {
    const pd = priceDims(), cd = ctaDims(), gap = int(S * 0.03);
    const pw = copy.price ? pd.w : 0;
    let cw = copy.cta ? cd.w : 0;
    if (pw && cw) cw = Math.min(cw, fullW - pw - gap);
    const ph = pd.h, ch = cd.h;
    const xStart = (w) => (rtl ? W - L - w : L), xEnd = (w) => (rtl ? L : W - L - w);
    if (rm === "ends") {
      if (pw) plan.text.priceBox = R(xStart(pw), int(top + (h - ph) / 2), pw, ph);
      if (cw) plan.text.ctaBox = R(pw ? xEnd(cw) : xStart(cw), int(top + (h - ch) / 2), cw, ch);
    } else {
      const rowW = pw + cw + (pw && cw ? gap : 0); let x = int((W - rowW) / 2);
      const items = [["price", pw, ph], ["cta", cw, ch]].filter((i) => i[1]); const ord = rtl ? items.slice().reverse() : items;
      for (const [k, w, hh] of ord) { const b = R(x, int(top + (h - hh) / 2), w, hh); if (k === "price") plan.text.priceBox = b; else plan.text.ctaBox = b; x += w + gap; }
    }
  };
  const rowHeight = () => (hasRow ? Math.max(copy.price ? priceDims().h : 0, copy.cta ? ctaDims().h : 0) : 0);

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
  } else if (comp === "editorial") {
    // مجلة: عنوان عريض بعرض الإعلان، عمود مزايا مرقّمة على جهة البداية، منتج كبير على لوح لوني ينزف إلى حافة الصورة
    const L = int(S * 0.06), fullW = int(S * 0.88), top = safeTop + int(S * 0.105);
    const bt = setTitleBlock({ left: L, width: fullW, top, maxH: int(S * 0.2), align: startAlign, size0: S * 0.082, subSize: S * 0.036, subMax: 2 });
    const rh = rowHeight(), rowTopE = hasRow ? ft - int(S * 0.03) - rh : ft - int(S * 0.02);
    const stageTop = bt + int(S * 0.03), stageBot = rowTopE - int(S * 0.025);
    if (story && features.length) {
      // قصة 9:16: لوح بعرض الصورة كاملاً والمنتج في وسطه كبيراً، وقائمة المزايا المرقّمة تحته بعرض الإعلان (لا عمود جانبي يترك فراغاً)
      const listH = int(S * (0.068 * features.length + 0.01));
      const stageBot2 = rowTopE - int(S * 0.03) - listH;
      plan.decor.panel = { shape: "rect", left: 0, top: stageTop, width: W, height: stageBot2 - stageTop };
      stageWithProduct({ stageTop: stageTop + int(S * 0.03), stageBot: stageBot2, maxW: S * 0.84, cx: int(W / 2), floorMargin: int(S * 0.04) });
      featList(L, stageBot2 + int(S * 0.02), fullW, rowTopE - int(S * 0.02), startAlign);
      layoutRow({ top: rowTopE, h: rh, L, fullW });
      plan.sideColumn = null;
      setDiscount(rtl ? S * 0.05 : W - S * 0.05 - S * 0.2, stageTop + S * 0.04, S * 0.18);
    } else {
    const colW = int(S * 0.34), colLeft = rtl ? W - L - colW : L;
    const aL = rtl ? 0 : L + colW + int(S * 0.025), aR = rtl ? W - L - colW - int(S * 0.025) : W;
    plan.decor.panel = { shape: "rect", left: aL, top: stageTop, width: aR - aL, height: stageBot - stageTop };
    set.ped = undefined;
    stageWithProduct({ stageTop: stageTop + int(S * 0.02), stageBot, maxW: (aR - aL) * 0.94, cx: int((aL + aR) / 2) + (rtl ? 0 : -int(S * 0.01)), floorMargin: int(S * 0.04) });
    if (features.length) featList(colLeft, stageTop + int(S * 0.02), colW, stageBot, startAlign);
    layoutRow({ top: rowTopE, h: rh, L, fullW });
    setDiscount(rtl ? aR - S * 0.2 : aL + S * 0.02, stageTop + S * 0.02, S * 0.18);
    }
    plan.sideColumn = null;
  } else if (comp === "minimal") {
    // بساطة: منتج في الوسط بمساحة هواء، نص مصغّر عند البداية، سعر بلا صندوق ورابط طلب
    const L = int(S * 0.07), fullW = int(S * 0.86);
    if (plan.text.brand) plan.text.brand = { ...plan.text.brand, box: R(rtl ? W - L - int(S * 0.5) : L, brandY, int(S * 0.5), int(S * 0.05)), align: startAlign };
    const rh = rowHeight(), rowTopM = hasRow ? ft - int(S * 0.035) - rh : ft - int(S * 0.02);
    let yb = rowTopM - int(S * 0.03);
    const fiH = features.length ? int(S * 0.05) : 0;
    const wantInline = features.length > 0;
    const subSize = S * 0.036, sl = sub ? Math.min(2, estLines(sub, subSize, fullW * 0.85)) : 0, sh = sl ? int(sl * subSize * 1.35) : 0;
    const f2 = fitTitle(title, fullW * 0.9, int(S * 0.17), S * 0.072, S * 0.046), th = int(f2.lines * f2.size * 1.28);
    const needed = (wantInline ? fiH + int(S * 0.02) : 0) + (sh ? sh + int(S * 0.012) : 0) + th;
    const stageMin = H * 0.4;
    let useInline = wantInline;
    if (yb - needed - (brandY + int(S * 0.07)) < stageMin && wantInline) { useInline = false; plan.dropped.push("features"); }
    if (useInline) { featInline(L, yb - fiH, fullW, startAlign); yb -= fiH + int(S * 0.02); }
    if (sh) { plan.text.sub = { text: sub, box: R(L, yb - sh, int(fullW * 0.85), sh), size: subSize, align: startAlign, lines: sl }; yb -= sh + int(S * 0.012); }
    plan.text.title = { text: title, box: R(L, yb - th, int(fullW * 0.9), th), size: f2.size, align: startAlign, lines: f2.lines };
    const titleTop = yb - th;
    layoutRow({ top: rowTopM, h: rh, L, fullW });
    stageWithProduct({ stageTop: brandY + int(S * 0.075), stageBot: titleTop - int(S * 0.02), maxW: S * 0.8, floorMargin: int(S * 0.03) });
    setDiscount(rtl ? S * 0.08 : W - S * 0.08 - S * 0.17, brandY + S * 0.08, S * 0.17);
  } else if (comp === "card") {
    // بطاقة: عنوان في الأعلى، قرص ضوء دائري يحمل المنتج (يتجاوز حافته العلوية)، وصف الطلب أسفله
    const L = int(S * 0.06), fullW = int(S * 0.88), top0 = brandY + int(S * 0.065);
    const bt = setTitleBlock({ left: L, width: fullW, top: top0, maxH: int(S * 0.17), align: "center", size0: S * 0.066, subSize: S * 0.034, subMax: 1 });
    const rh = rowHeight(), rowTopC = hasRow ? ft - int(S * 0.03) - rh : ft - int(S * 0.02);
    let y0 = bt + int(S * 0.012);
    const fiH = features.length ? int(S * 0.05) : 0;
    let discTop = y0 + (fiH ? fiH + int(S * 0.012) : int(S * 0.01));
    let D = Math.min(rowTopC - int(S * 0.025) - discTop, int(S * 0.82));
    if (D < S * 0.44 && fiH) { plan.dropped.push("features"); discTop = y0 + int(S * 0.01); D = Math.min(rowTopC - int(S * 0.025) - discTop, int(S * 0.82)); }
    else if (fiH) featInline(L, y0, fullW, "center");
    D = Math.max(D, int(S * 0.3));
    const cy = discTop + D / 2;
    plan.decor.panel = { shape: "circle", cx: W / 2, cy, r: D / 2 };
    set.ped = undefined;
    const { dw, dh } = fitProduct(int(D * 0.86), int(D * 1.02));
    const baseY = int(discTop + D - D * 0.1);
    Object.assign(place, { cx: W / 2, baseY, dw, dh });
    plan.set.horizon = clampH(baseY - dh * 0.4);
    layoutRow({ top: rowTopC, h: rh, L, fullW, mode: "center" });
    setDiscount(rtl ? W / 2 - D / 2 - S * 0.02 : W / 2 + D / 2 - S * 0.14, discTop, S * 0.17);
  } else if (comp === "cinema") {
    // سينمائي: شريطان علويان/سفليان، منتج ضخم مضاء، عنوان بحروف واسعة فوق صف الطلب
    const L = int(S * 0.06), fullW = int(S * 0.88);
    const barT = safeTop + int(S * 0.08), barB = hasContact ? 0 : int(S * 0.07);
    plan.decor.bars = { top: barT, bottom: hasContact ? 0 : barB + safeBottom, safeBottom };
    if (plan.text.brand) plan.text.brand = { ...plan.text.brand, box: R(int(S * 0.2), safeTop + int((barT - safeTop - S * 0.05) / 2), int(S * 0.6), int(S * 0.05)) };
    const rh = rowHeight(), rowTopCi = hasRow ? ft - barB - int(S * 0.03) - rh : ft - barB - int(S * 0.02);
    let yb = rowTopCi - int(S * 0.03);
    const fiH = features.length ? int(S * 0.05) : 0;
    const subSize = S * 0.036, sl = sub ? Math.min(2, estLines(sub, subSize, fullW * 0.9)) : 0, sh = sl ? int(sl * subSize * 1.35) : 0;
    const f2 = fitTitle(title, fullW, int(S * 0.2), S * 0.074, S * 0.046), th = int(f2.lines * f2.size * 1.28);
    const needed = (fiH ? fiH + int(S * 0.015) : 0) + (sh ? sh + int(S * 0.01) : 0) + th;
    let inline = !!fiH;
    if (yb - needed - barT < H * 0.42 && fiH) { inline = false; plan.dropped.push("features"); }
    if (inline) { featInline(L, yb - fiH, fullW, "center"); yb -= fiH + int(S * 0.015); }
    if (sh) { plan.text.sub = { text: sub, box: R(L, yb - sh, fullW, sh), size: subSize, align: "center", lines: sl }; yb -= sh + int(S * 0.01); }
    plan.text.title = { text: title, box: R(L, yb - th, fullW, th), size: f2.size, align: "center", lines: f2.lines };
    const titleTop = yb - th;
    plan.decor.fadeBottom = { top: titleTop - int(S * 0.09) };
    layoutRow({ top: rowTopCi, h: rh, L, fullW, mode: "center" });
    stageWithProduct({ stageTop: barT + int(S * 0.015), stageBot: titleTop - int(S * 0.01), maxW: S * 0.86, floorMargin: int(S * 0.03) });
    setDiscount(rtl ? S * 0.05 : W - S * 0.05 - S * 0.17, barT + S * 0.03, S * 0.17);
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
    const compact = features.length >= 2; // مزايا أكثر: عنوان أصغر قليلاً وتباعد أضيق بدل إسقاط المزايا
    const bt = setTitleBlock({ left: textLeft, width: colW, top: top + int(stageH * (compact ? 0.03 : 0.06)), maxH: int(stageH * (compact ? 0.3 : 0.34)), align: startAlign, size0: S * (compact ? 0.066 : 0.074), subSize: S * (compact ? 0.036 : 0.04), subMax: compact ? 2 : 3 });
    // العمود يُبنى من الأسفل إلى الأعلى: الزر ثم السعر ثم المزايا؛ لا شيء يتجاوز حدّ التذييل
    const hasOldP = !!(copy.oldPrice && copy.price), prH = hasOldP ? int(btnH * (compact ? 1.2 : 1.3)) : btnH; // مع سعر قديم: بطاقة أطول ليكون السطران مقروءين
    const limit = stageBot - int(S * 0.012), gapV = int(S * 0.02);
    const cb = copy.cta ? R(textLeft, limit - btnH, colW, btnH) : null;
    const pr = copy.price ? R(textLeft, (cb ? cb.top - gapV : limit) - prH, int(colW * 0.7), prH) : null;
    const featLimit = (pr ? pr.top : cb ? cb.top : limit) - gapV;
    let y = bt + int(S * 0.025);
    plan.text.featuresList = [];
    for (const f of features.slice(0, 3)) {
      const fh2 = int(S * (compact ? 0.05 : 0.055));
      if (y + fh2 > featLimit) break; // لا مكان: تُسجَّل في plan.dropped ويُنبَّه التاجر بدل أن تتراكب مع السعر
      plan.text.featuresList.push({ text: f, box: R(textLeft, y, colW, fh2), size: S * (compact ? 0.036 : 0.04), align: startAlign }); y += int(S * (compact ? 0.056 : 0.066));
    }
    plan.text.priceBox = pr; plan.text.ctaBox = cb;
    plan.sideColumn = { left: textLeft, width: colW, side: rtl ? "right" : "left" };
    setDiscount(prodSide === "left" ? prodCx - S * 0.22 : prodCx + S * 0.05, top, S * 0.17);
    if (tpl) { // هوية القالب على التقسيم الجانبي (الأفقي خصوصاً): لوح/قرص/أشرطة بدل تكرار شكل واحد
      if (tpl.comp === "editorial") plan.decor.panel = { shape: "rect", left: prodSide === "left" ? 0 : int(W * 0.5), top: int(top - S * 0.04), width: int(W * 0.5), height: int(stageBot - top + S * 0.04 + (landscape ? 0 : 0)) };
      else if (tpl.comp === "card") plan.decor.panel = { shape: "circle", cx: prodCx, cy: int(top + stageH / 2), r: int(Math.min(stageH * 0.5, W * 0.22)) };
      else if (tpl.comp === "cinema") plan.decor.bars = { top: brandY + int(S * 0.068), bottom: hasContact ? 0 : int(S * 0.06), safeBottom };
    }
  }

  if (comp !== "split" && !CUSTOM) {
    if (showFeatures && style.feat !== "chips") { // هوية بلا شرائح: سطر مزايا واحد مدمج بدل الشرائح
      featInline(int(S * 0.05), int(chipCy - S * 0.025), int(S * 0.9), "center"); plan.layout.showFeatures = false;
    } else if (showFeatures) {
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


/* ---------------- شارة الخصم: موضع لا يغطي المنتج ولا النصوص (قوالب M2) ---------------- */
const BADGE_SIZE = { burst: [0.21, 0.21], seal: [0.19, 0.19], ring: [0.17, 0.17], diamond: [0.17, 0.17], tag: [0.19, 0.12], flag: [0.2, 0.11], stamp: [0.21, 0.11], pill: [0.2, 0.085], ribbon: [0.27, 0.27] };
// شريط الزاوية قطري: نقيس تداخله بعيّنات داخل المستطيل ضمن الشريط الفعلي لا ضمن المربع كله
function ribbonFrac(corner, sz, oy, W, rect) {
  const lim = sz * 1.1; let hit = 0, n = 0;
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
    const x = rect.left + rect.width * (i + 0.5) / 7, y = rect.top + rect.height * (j + 0.5) / 7;
    const lx = corner === "right" ? W - x : x, ly = y - oy; n++;
    if (lx < 0 || ly < 0 || lx > lim || ly > lim) continue;
    if (Math.abs(lx + ly - 0.88 * sz) <= 0.25 * sz) hit++;
  }
  return n ? hit / n : 0;
}
// المستطيل الذي تشغله الشارة فعلياً عند الرسم (الانفجار يتجاوز صندوقه ×1.18، واللصيقة المدوّرة قليلاً)
export function badgeVisual(kind, box) {
  const g = kind === "burst" ? 1.18 : kind === "stamp" || kind === "tag" ? 1.05 : 1.0;
  const cx = box.left + box.width / 2, cy = box.top + box.height / 2, w = box.width * g, h = box.height * g;
  return R(cx - w / 2, cy - h / 2, w, h);
}
function placeBadge(plan, W, H, S, tpl, rtl) {
  const d = plan.text.discount; if (!d) return;
  const kind = tpl?.badge || "burst";
  const [fw, fh] = BADGE_SIZE[kind] || [0.2, 0.2];
  const p = plan.product;
  const prod = R(p.cx - p.dw / 2 + p.dw * 0.05, p.baseY - p.dh + p.dh * 0.05, p.dw * 0.9, p.dh * 0.9);
  const others = [];
  const t = plan.text;
  for (const k of ["title", "sub", "price", "cta", "brand"]) if (t[k]?.box) others.push(t[k].box);
  if (t.priceBox) others.push(t.priceBox); if (t.ctaBox) others.push(t.ctaBox);
  (t.features || []).forEach((f) => others.push(f.box)); (t.featuresList || []).forEach((f) => others.push(f.box)); if (t.featuresInline?.box) others.push(t.featuresInline.box);
  if (plan.footer) others.push(R(0, plan.footer.top, W, H - plan.footer.top));
  if (plan.decor?.bars) others.push(R(0, 0, W, plan.decor.bars.top));
  const m = S * 0.03, top0 = Math.max(plan.layout.safeTop + S * 0.05, plan.decor?.bars ? plan.decor.bars.top + S * 0.01 : 0);
  const bottomLimit = (plan.footer ? plan.footer.top : plan.layout.ft) - S * 0.01;
  const cost = (b) => {
    const v = badgeVisual(kind, b), av = area(v);
    const fp = overlapArea(prod, v) / av; return Math.max(0, fp - 0.08) * 10 + fp * 0.4 + others.reduce((a, o) => a + overlapArea(o, v) / av, 0) * 12;
  };
  if (kind === "ribbon") { // شريط زاوية: نصغّره تدريجياً حتى لا يلامس شيئاً
    let best = null;
    for (const k of [1, 0.85, 0.7, 0.58]) {
      const w = S * fw * k;
      for (const side of ["left", "right"]) {
        const bx = side === "left" ? R(0, plan.layout.safeTop, w * 1.1, w * 1.1) : R(W - w * 1.1, plan.layout.safeTop, w * 1.1, w * 1.1);
        const sc = ribbonFrac(side, w, plan.layout.safeTop, W, prod) * 6 + others.reduce((a, o) => a + ribbonFrac(side, w, plan.layout.safeTop, W, o), 0) * 12 + (1 - k) * 0.01;
        if (!best || sc < best.sc) best = { sc, side, bx, w };
      }
      if (best.sc < 0.02) break;
    }
    d.box = best.bx; d.corner = best.side; d.size = best.w; plan.badgeScore = best.sc;
    if (best.sc > 0.05) plan.notes.push("badge_tight");
    return;
  }
  // بحث شبكي: نأخذ أول مقاس (من الكامل إلى 70%) يوجد له موضع بلا أي تداخل؛ وإلا أقل تداخل
  let best = null;
  for (const k of [1, 0.9, 0.8, 0.7]) {
    const w = S * fw * k, h = S * fh * k, g = kind === "burst" ? 1.18 : 1.05, ex = (g - 1) * 0.5;
    const x0 = m + w * ex, x1 = W - m - w - w * ex, y0 = top0 + h * ex, y1 = bottomLimit - h - h * ex;
    if (x1 < x0 || y1 < y0) continue;
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 14; j++) {
      const x = x0 + (x1 - x0) * i / 10, y = y0 + (y1 - y0) * j / 14, b = R(x, y, w, h);
      // تفضيل الزاوية العلوية القريبة من اتجاه القراءة ثم أي زاوية؛ والمركز الأوسط أقل تفضيلاً
      const cornerD = Math.min(Math.abs(x - (rtl ? x0 : x1)), Math.abs(x - (rtl ? x1 : x0))) / W + Math.min(Math.abs(y - y0), Math.abs(y - y1)) / H * 0.5;
      const sc = cost(b) + cornerD * 0.05;
      if (!best || sc < best.sc) best = { sc, b, w };
    }
    if (best && best.sc < 0.06) break;
  }
  if (best) { d.box = best.b; d.corner = null; d.size = best.w; plan.badgeScore = best.sc; if (best.sc >= 0.06) plan.notes.push("badge_tight"); }
}

/* تدقيق هندسي مستقل: يجمع كل التصادمات الممكنة (شارة/منتج/نصوص/مزايا/تذييل، حدود، تباين) لاستخدامه في الاختبارات والـ API */
export function auditPlan(plan) {
  const issues = [], W = plan.W, H = plan.H, t = plan.text, p = plan.product;
  const prod = R(p.cx - p.dw / 2 + p.dw * 0.06, p.baseY - p.dh + p.dh * 0.06, p.dw * 0.88, p.dh * 0.88);
  const named = [];
  for (const k of ["title", "sub", "price", "cta", "brand"]) if (t[k]?.box) named.push([k, t[k].box]);
  if (t.priceBox) named.push(["priceBox", t.priceBox]); if (t.ctaBox) named.push(["ctaBox", t.ctaBox]);
  (t.features || []).forEach((f, i) => named.push(["chip" + i, f.box])); (t.featuresList || []).forEach((f, i) => named.push(["feat" + i, f.box])); if (t.featuresInline?.box) named.push(["featInline", t.featuresInline.box]);
  if (plan.footer) named.push(["footer", R(0, plan.footer.top, W, H - plan.footer.top)]);
  const behind = !!t.title?.behind;
  for (const [k, b] of named) {
    if (b.left < -1 || b.top < -1 || b.left + b.width > W + 1 || b.top + b.height > H + 1) issues.push(`bounds:${k}`);
    if (!(k === "title" && behind) && k !== "footer") { const o = overlapArea(prod, b) / area(b); if (o > 0.08) issues.push(`product/${k}:${o.toFixed(2)}`); }
  }
  if (t.discount?.box) {
    const kind = plan.tpl?.badge || "burst";
    if (kind === "ribbon") {
      const dd = t.discount, oy = plan.layout.safeTop;
      const fp = ribbonFrac(dd.corner, dd.size, oy, W, prod); if (fp > 0.05) issues.push(`badge/product:${fp.toFixed(2)}`);
      for (const [k, b] of named) { const f = ribbonFrac(dd.corner, dd.size, oy, W, b); if (f > 0.03) issues.push(`badge/${k}:${f.toFixed(2)}`); }
    } else {
    const v = badgeVisual(kind, t.discount.box), av = area(v);
    if (v.left < -1 || v.top < -1 || v.left + v.width > W + 1 || v.top + v.height > H + 1) issues.push("badge/bounds");
    const op = overlapArea(prod, v) / av; if (op > 0.12) issues.push(`badge/product:${op.toFixed(2)}`);
    for (const [k, b] of named) { const o = overlapArea(b, v) / Math.min(av, area(b)); if (o > 0.02) issues.push(`badge/${k}:${o.toFixed(2)}`); }
    }
  }
  for (let i = 0; i < named.length; i++) for (let j = i + 1; j < named.length; j++) {
    const [ka, a] = named[i], [kb, b] = named[j];
    if ((ka === "price" && kb === "priceBox") || (ka === "cta" && kb === "ctaBox") || (ka === "priceBox" && kb === "price") || (ka === "ctaBox" && kb === "cta")) continue;
    if (ka === "footer" || kb === "footer") { if (overlapArea(a, b) / Math.min(area(a), area(b)) > 0.03) issues.push(`clash:${ka}/${kb}`); continue; }
    if (overlapArea(a, b) / Math.min(area(a), area(b)) > 0.05) issues.push(`clash:${ka}/${kb}`);
  }
  // تسلسل بصري: المنتج هو البطل، وصف السعر/الزر لا يطغى على العنوان
  const pr = Math.max(p.dw / W, p.dh / H); // أكبر بُعد نسبي: يصلح للمنتج الطويل الرفيع (جوال) والعريض المسطّح (حذاء)
  if (pr < 0.4) issues.push(`hierarchy:product_small:${pr.toFixed(2)}`);
  const rowArea = (t.priceBox ? area(t.priceBox) : 0) + (t.ctaBox ? area(t.ctaBox) : 0);
  if (rowArea / (W * H) > 0.13) issues.push(`hierarchy:row_heavy:${(rowArea / (W * H)).toFixed(2)}`);
  if (t.title && t.title.size < Math.min(W, H) * 0.04) issues.push("hierarchy:title_small");
  return issues;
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
  if (t.featuresInline?.box) textRects.push(["featureI", t.featuresInline.box]);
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
  // توحيد نظام الأرقام داخل الإعلان: أرقام لاتينية (0-9) في كل النصوص، كما في إعلانات الإمارات الشائعة؛ request.digits = "ar" لأرقام عربية-هندية
  if (copy) {
    const toLatin = (t) => String(t).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
    const toArabic = (t) => String(t).replace(/[0-9]/g, (d) => String.fromCharCode(0x660 + Number(d)));
    const conv = request?.digits === "ar" ? toArabic : toLatin;
    const nc = { ...copy };
    for (const k of ["title", "subtitle", "price", "oldPrice", "discount", "cta", "shopName", "whatsapp", "instagram", "location", "website"]) if (typeof nc[k] === "string") nc[k] = conv(nc[k]);
    if (Array.isArray(nc.features)) nc.features = nc.features.map((f) => (typeof f === "string" ? conv(f) : f));
    copy = nc;
  }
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

  // قالب M2 (اختياري): request.template = "auto" | معرّف قالب. بدونه يعمل المسار القديم كما هو (توافق التصاميم المحفوظة).
  const analysisFor = analysis;
  let tpl = null;
  if (request.template) {
    const ranked = rankTemplates({ group: groupId, format, analysis: analysisFor, hasDiscount: !!copy?.discount, hasPrice: !!copy?.price, titleLen: (copy?.title || "").length, hasContact, variant });
    tpl = request.template === "auto" ? ranked[0] : getTemplate(request.template) || ranked[0];
    if (!request.scene) request = { ...request, scene: tpl.scene };
  }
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
    const make = (comp0) => {
    let comp = comp0;
    set.ped = tmpl.ped && !["split", "card", "editorial", "minimal"].includes(comp) ? tmpl.ped : undefined;
    let plan = build({ language, W, H, story, rtl, copy, hasContact, comp, analysis, productSize, set, P, mode, tpl });
    // العنوان خلف المنتج يحتاج أن يبقى مقروءاً على جانبيه: إن كان المنتج عريضاً مقارنة بعرض العنوان نستخدم التكوين المركزي
    if (comp === "behind" && plan.text.title) {
      const tw = (plan.text.title.text || "").length * plan.text.title.size * 0.5;
      if (plan.product.dw > tw * 0.42) { comp = "hero"; plan = build({ language, W, H, story, rtl, copy, hasContact, comp, analysis, productSize, set, P, mode, tpl }); }
    }
    // الحبر يُحسب على لون الجدار الفعلي خلف النص
    const wallMid = comp === "split" ? mix(set.wall[1], set.tone || set.floor[0], 0.5) : mix(set.wall[0], set.wall[1], 0.4);
    plan.P = ensureReadable({ ...P, bg: comp === "split" ? [wallMid, wallMid] : [set.wall[0], set.wall[1]] });
    plan.P.dark = set.dark;
    if (set.dark) plan.P.sub = mix(plan.P.sub, plan.P.ink, 0.7); // شعاع الإضاءة يفتّح الخلفية خلف العنوان الفرعي: نرفع تباينه في المشاهد الداكنة
    if (tpl) {
      placeBadge(plan, W, H, W > H * 1.2 ? H : W, tpl, rtl);
      // المنتج يملأ العرض ولا موضع للشارة؟ نصغّر المنتج قليلاً بدل أن تغطي الشارة المنتج أو النص
      for (let i = 0; i < 4 && plan.text.discount && plan.badgeScore > 0.15; i++) {
        plan.product.dw = int(plan.product.dw * 0.93); plan.product.dh = int(plan.product.dh * 0.93); plan.notes.push("shrink_for_badge");
        placeBadge(plan, W, H, W > H * 1.2 ? H : W, tpl, rtl);
      }
    }
    const rv = review(plan, W, H);
    let guard = 0, cur = rv;
    while (cur.score < 85 && guard++ < 3) {
      if (plan.text.sub && cur.notes.some((n) => n.includes("sub"))) { plan.text.sub = null; plan.notes.push("drop_sub"); if (!plan.dropped.includes("subtitle")) plan.dropped.push("subtitle"); }
      else if (plan.text.features?.length && cur.notes.some((n) => n.includes("feature"))) { plan.text.features = []; plan.layout.showFeatures = false; plan.notes.push("drop_features"); if (!plan.dropped.includes("features")) plan.dropped.push("features"); }
      else if (cur.notes.some((n) => n.startsWith("overlap:") || n.startsWith("hidden:"))) { const f = 0.93; plan.product.dw = int(plan.product.dw * f); plan.product.dh = int(plan.product.dh * f); plan.notes.push("shrink_product"); }
      else break;
      cur = review(plan, W, H);
    }
    plan.qa = { score: cur.score, notes: cur.notes.concat(plan.notes), ratio: cur.ratio };
    { // جرد نهائي مستقل عن الفروع: كل ميزة/عنوان فرعي مطلوب ولم يظهر يُسجَّل في plan.dropped (يصل للتاجر كتنبيه)
      const want = (copy.features || []).filter(Boolean).slice(0, 3).length, T0 = plan.text;
      const shown = (T0.features?.length || 0) + (T0.featuresList?.length || 0) + (T0.featuresInline ? want : 0);
      if (want && shown < want && !plan.dropped.includes("features")) plan.dropped.push("features");
      if (copy.subtitle && !T0.sub && !plan.dropped.includes("subtitle")) plan.dropped.push("subtitle");
    }
    return plan;
    };
    if (tpl) comp = W > H * 1.2 ? "split" : story && tpl.comp === "split" ? "hero" : tpl.comp;
    let plan = make(comp);
    // لا نحذف معلومات المنتج بصمت: إن اضطر القالب لإسقاط مزايا/عنوان فرعي نجرّب توزيعاً بديلاً يتّسع لها بالكامل (نفس هوية القالب)، وإلا نُبقي الأقل خسارة ونُنبّه التاجر عبر plan.dropped
    const dom = (pl) => Math.max(pl.product.dw / W, pl.product.dh / H);
    if (tpl && (plan.dropped.length || dom(plan) < 0.4) && !(W > H * 1.2)) {
      // المنتج هو البطل أيضاً: إن صغر المنتج عن 40% من اللوحة نجرّب توزيعاً بديلاً يكبّره دون إسقاط شيء
      let bestAlt = plan;
      for (const alt of story ? ["hero"] : ["split", "hero", "behind"]) {
        if (alt === comp) continue;
        const p2 = make(alt);
        const better = p2.dropped.length < bestAlt.dropped.length || (p2.dropped.length === bestAlt.dropped.length && (dom(p2) > dom(bestAlt) + 0.04 || p2.qa.score > bestAlt.qa.score + 5) && p2.qa.score >= bestAlt.qa.score - 8);
        if (better) { p2.altLayout = alt; bestAlt = p2; }
        if (!bestAlt.dropped.length && dom(bestAlt) >= 0.4) break;
      }
      plan = bestAlt;
    }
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
  best.motion = motionFor(tpl); // هوية الحركة للفيديو (null للمسار القديم: السلوك كما كان)
  best.tpl = tpl ? { id: tpl.id, group: tpl.group, comp: tpl.comp, badge: tpl.badge, price: tpl.price, cta: tpl.cta, footer: tpl.footer, feat: tpl.feat, font: tpl.font, caps: tpl.caps } : null;
  best.audit = auditPlan(best);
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

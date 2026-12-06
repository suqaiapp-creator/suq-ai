import { PALETTES, FORMATS } from "./themes";

/*
 * يبني طبقات الإعلان لمحرك renderTemplateImage الموجود (بدون ذكاء اصطناعي).
 * كل القياسات أعداد صحيحة داخل حدود اللوحة.
 */
const int = (v) => Math.round(v);
const hasArabic = (t) => /[\u0600-\u06FF]/.test(t);
const lang = (t) => (hasArabic(t) ? "ar" : "en");

function text(value, box, { size, color, bold = true, align = "centre", v = "centre" }) {
  return {
    type: "text",
    text: value,
    left: box.left,
    top: box.top,
    width: box.width,
    height: box.height,
    fontSize: int(size),
    color,
    fontWeight: bold ? "bold" : "normal",
    language: lang(value),
    align,
    verticalAlign: v,
  };
}

function clampBox(b, W, H) {
  const width = Math.max(1, Math.min(int(b.width), W));
  const height = Math.max(1, Math.min(int(b.height), H));
  const left = Math.max(0, Math.min(int(b.left), W - width));
  const top = Math.max(0, Math.min(int(b.top), H - height));
  return { left, top, width, height };
}

const LABELS = {
  ar: { whatsapp: "واتساب", location: "الموقع", instagram: "انستقرام", website: "الموقع الإلكتروني" },
  en: { whatsapp: "WhatsApp", location: "Location", instagram: "Instagram", website: "Website" },
};
const LRM = "\u200E";
// الأرقام المفصولة بمسافات تنعكس في النص العربي (RTL): نضمّ الرقم في كتلة واحدة
const phone = (v) => String(v).replace(/[\s\u00A0]+/g, "");
const handle = (v) => LRM + String(v);

/** قياسات مشتركة بين الصورة (السيرفر) والفيديو (المتصفح) لضمان تطابق التصميم */
export function studioGeometry({ format = "1:1", layout = "hero", language = "ar", copy, productSize = null }) {
  const dims = FORMATS[format] || FORMATS["1:1"];
  const rtl = language !== "en";
  const W = dims.width;
  const H = dims.height;
  const tall = H > W * 1.1;
  const story = H > W * 1.7;
  const B = layout === "headline";

  const safeTop = story ? int(W * 0.17) : 0;
  const safeBottom = story ? int(W * 0.13) : 0;
  const hasContact = !!(copy.whatsapp || copy.instagram || copy.location || copy.website);
  const fh = hasContact ? int(W * (tall ? 0.15 : 0.13)) : int(W * 0.035); // بدون بيانات تواصل: شريط رفيع
  const ft = H - fh - safeBottom;
  const btnH = int(W * 0.095);
  const btnCy = int(ft - W * 0.085);
  const features = (copy.features || []).filter(Boolean).slice(0, 3);
  const chipH = int(W * 0.062);
  const chipCy = int(btnCy - W * 0.095);
  const rowTop = features.length ? chipCy - chipH / 2 : btnCy - btnH / 2;

  const titleSize = W * (format === "1:1" ? 0.058 : 0.064);
  const perLine = Math.floor((W * 0.88) / (titleSize * 0.52));
  const lines = copy.title.length > perLine ? 2 : 1;
  const titleH = int(titleSize * 1.3 * lines);
  const subH = tall && copy.subtitle ? int(W * 0.065) : 0;

  const SP = layout === "spotlight";
  const SPLIT = layout === "split" && !story;
  let titleTop, prodTop, prodBottom;
  if (SPLIT) {
    titleTop = int(safeTop + W * 0.11);
    prodTop = int(safeTop + W * 0.11);
    prodBottom = int(rowTop - W * 0.03);
  } else if (!B) {
    titleTop = int(rowTop - W * 0.04 - titleH - subH);
    prodTop = int(safeTop + W * 0.11);
    prodBottom = int(titleTop - W * 0.015);
  } else {
    titleTop = int(safeTop + W * 0.12);
    prodTop = int(titleTop + titleH + subH + W * 0.03);
    prodBottom = int(rowTop - W * 0.03);
  }
  const areaH = prodBottom - prodTop;
  let boxW = int(Math.min(copy.discount ? W * 0.6 : W * 0.78, W * 0.84));
  let boxH = int(Math.max(120, Math.min(areaH * 0.94, W * 1.25)));
  let cxv = int(W / 2);
  let cyv = null;
  let split = null;
  if (SP) {
    boxW = int(W * 0.6);
    boxH = int(Math.max(120, Math.min(areaH * 0.78, W * 0.62)));
  }
  if (SPLIT) {
    const half = int(W * 0.46);
    boxW = half;
    boxH = int(Math.max(120, Math.min(areaH * 0.94, W * 1.1)));
    if (copy.discount) { boxH = int(Math.max(120, areaH * 0.8)); cyv = int(prodBottom - boxH / 2 - areaH * 0.02); }
    cxv = rtl ? int(W * 0.05 + half / 2) : int(W - W * 0.05 - half / 2);
    const tl = rtl ? int(W * 0.53) : int(W * 0.05);
    const tw = int(W * 0.42);
    split = {
      textLeft: tl, textWidth: tw,
      titleTop: int(prodTop + areaH * 0.1), titleH: int(areaH * 0.46),
      subTop: int(prodTop + areaH * 0.58), subH: int(areaH * 0.24),
    };
  }
  const pw = productSize?.width || 1;
  const ph = productSize?.height || 1;
  const sc = productSize ? Math.min(boxW / pw, boxH / ph) : 1;
  const dw = productSize ? int(pw * sc) : boxW;
  const dh = productSize ? int(ph * sc) : boxH;
  return {
    W, H, rtl, tall, story, B, safeTop, safeBottom, fh, ft, btnH, btnCy, features, chipH, chipCy,
    titleSize, lines, titleH, subH, titleTop, prodTop, prodBottom, areaH, dw, dh,
    cx: cxv, cy: cyv ?? int((prodTop + prodBottom) / 2), SP, SPLIT, split,
  };
}

/** صف السعر + الزر: يرجع مربعات الموضع حسب اتجاه اللغة */
export function priceButtonBoxes(G, copy) {
  const { W, btnH, btnCy, rtl } = G;
  const priceW = copy.price ? int(Math.min(W * 0.34, Math.max(W * 0.22, copy.price.length * W * 0.03 + W * 0.08))) : 0;
  const gapR = int(W * 0.03);
  const btnW = copy.cta ? int(copy.price ? W * 0.9 - priceW - gapR : W * 0.5) : 0;
  const rowW = priceW + btnW + (priceW && btnW ? gapR : 0);
  let x = rowW >= int(W * 0.89) ? int(W * 0.05) : int((W - rowW) / 2);
  const items = [];
  if (priceW) items.push(["price", priceW]);
  if (btnW) items.push(["cta", btnW]);
  const order = rtl ? items.slice().reverse() : items; // السعر أول عنصر في اتجاه القراءة
  const out = {};
  for (const [kind, w] of order) {
    out[kind] = clampBox({ left: x, top: btnCy - btnH / 2, width: w, height: btnH }, W, G.H);
    x += w + gapR;
  }
  return out;
}

export function contactRows(copy, language = "ar") {
  const L = LABELS[language] || LABELS.ar;
  const first = [];
  const second = [];
  if (copy.whatsapp) first.push(`${L.whatsapp}: ${phone(copy.whatsapp)}`);
  if (copy.location) first.push(`${L.location}: ${copy.location}`);
  if (copy.instagram) second.push(`${L.instagram}: ${handle(copy.instagram)}`);
  if (copy.website) second.push(`${L.website}: ${copy.website}`);
  return { first, second };
}

export function buildStudioRender({
  format = "1:1",
  palette = "night",
  layout = "hero",
  language = "ar",
  copy,
  productBuffer,
  productSize = null,
  logoBuffer = null,
}) {
  const G = studioGeometry({ format, layout, language, copy, productSize });
  const { W, H, rtl, tall, B, safeTop, fh, ft, btnH, features, chipH, chipCy, titleSize, titleH, subH, titleTop, prodTop, areaH, dw, dh, cx, cy, SP, SPLIT, split } = G;
  const P = PALETTES[palette] || PALETTES.night;
  const sub = copy.subtitle;
  const endAlign = rtl ? "left" : "right";
  const startAlign = rtl ? "right" : "left";
  const layers = [];

  // ---------- الخلفية ----------
  layers.push({
    type: "gradient", left: 0, top: 0, width: W, height: H,
    gradient: { type: "linear", x1: 0, y1: 0, x2: 0.4, y2: 1, stops: [{ offset: 0, color: P.bg[0] }, { offset: 1, color: P.bg[1] }] },
  });
  if (B) {
    layers.push({ type: "rectangle", left: int(W * 0.05), top: prodTop, width: int(W * 0.9), height: areaH, color: P.accent, radius: int(W * 0.05), opacity: 0.13 });
  }
  if (SP) {
    const d = int(Math.min(W * 0.86, areaH * 0.98));
    layers.push({ type: "ellipse", ...clampBox({ left: cx - d / 2, top: cy - d / 2, width: d, height: d }, W, H), color: P.accent, opacity: 0.2 });
    const d2 = int(d * 0.84);
    layers.push({ type: "ellipse", ...clampBox({ left: cx - d2 / 2, top: cy - d2 / 2, width: d2, height: d2 }, W, H), color: P.accent, opacity: 0.12, strokeWidth: 3, strokeColor: P.accent });
  }
  const g = Math.max(dw, dh) * 1.05;
  layers.push({
    type: "gradient", ...clampBox({ left: cx - g, top: cy - g, width: g * 2, height: g * 2 }, W, H),
    gradient: { type: "radial", cx: 0.5, cy: 0.5, radius: 0.5, stops: [{ offset: 0, color: P.accent, opacity: 0.38 }, { offset: 1, color: P.accent, opacity: 0 }] },
  });

  // ---------- المنتج + الظل ----------
  const shW = int(dw * 0.9);
  layers.push({
    type: "contact_shadow",
    ...clampBox({ left: cx - shW / 2, top: cy + dh / 2 - shW * 0.06, width: shW, height: Math.max(20, shW * 0.16) }, W, H),
    color: "#000000",
    studio: { ambientOpacity: 0.3, contactOpacity: 0.45, contactWidth: 0.7, contactHeight: 0.35 },
  });
  layers.push({
    type: "image", buffer: productBuffer, fit: "contain",
    ...clampBox({ left: cx - dw / 2, top: cy - dh / 2, width: dw, height: dh }, W, H),
  });

  // ---------- الشريط العلوي: الشعار + اسم المحل ----------
  const brandSize = W * 0.04;
  const brandName = copy.shopName;
  if (brandName) {
    const bw = int(Math.min(W * 0.5, brandName.length * brandSize * 0.62 + 20));
    const bx = int((W - bw) / 2);
    const by = int(safeTop + W * 0.03);
    layers.push(text(brandName, clampBox({ left: bx, top: by, width: bw, height: W * 0.055 }, W, H), { size: brandSize, color: P.ink }));
    if (logoBuffer) {
      const d = int(W * 0.065);
      layers.push({ type: "image", buffer: logoBuffer, fit: "cover", radius: Math.floor(d / 2), ...clampBox({ left: bx - d - W * 0.02, top: by - W * 0.004, width: d, height: d }, W, H) });
    }
  }

  // ---------- شارة الخصم ----------
  if (copy.discount) {
    const d = int(W * 0.19);
    const box = clampBox({ left: rtl ? W * 0.05 : W - W * 0.05 - d, top: prodTop + W * 0.01, width: d, height: d }, W, H);
    layers.push({ type: "rectangle", ...box, color: "#E53935", radius: Math.floor(d / 2) });
    layers.push(text(copy.discount, clampBox({ left: box.left + d * 0.08, top: box.top, width: d * 0.84, height: d }, W, H), { size: W * 0.036, color: "#FFFFFF" }));
  }

  // ---------- العنوان والوصف ----------
  if (SPLIT) {
    const al = rtl ? "right" : "left";
    layers.push(text(copy.title, clampBox({ left: split.textLeft, top: split.titleTop, width: split.textWidth, height: split.titleH }, W, H), { size: W * 0.056, color: P.ink, align: al, v: "bottom" }));
    if (sub) layers.push(text(sub, clampBox({ left: split.textLeft, top: split.subTop, width: split.textWidth, height: split.subH }, W, H), { size: W * 0.036, color: P.sub, bold: false, align: al, v: "top" }));
  } else {
    layers.push(text(copy.title, clampBox({ left: W * 0.06, top: titleTop, width: W * 0.88, height: titleH }, W, H), { size: titleSize, color: P.ink }));
    if (subH) {
      layers.push(text(sub, clampBox({ left: W * 0.06, top: titleTop + titleH, width: W * 0.88, height: subH }, W, H), { size: W * 0.038, color: P.sub, bold: false }));
    }
  }

  // ---------- الميزات ----------
  if (features.length) {
    const gap = int(W * 0.02);
    const cw = int((W * 0.9 - gap * (features.length - 1)) / features.length);
    features.forEach((f, i) => {
      const left = rtl ? int(W * 0.95 - cw - i * (cw + gap)) : int(W * 0.05 + i * (cw + gap));
      const box = clampBox({ left, top: chipCy - chipH / 2, width: cw, height: chipH }, W, H);
      layers.push({ type: "rectangle", ...box, color: P.accent, radius: Math.floor(chipH / 2), strokeWidth: 2, strokeColor: P.accent, opacity: 0.28 });
      layers.push(text(f, clampBox({ left: box.left + 8, top: box.top, width: box.width - 16, height: box.height }, W, H), { size: W * 0.032, color: P.ink }));
    });
  }

  // ---------- صف السعر + زر الطلب ----------
  const boxes = priceButtonBoxes(G, copy);
  if (boxes.price) {
    layers.push({ type: "rectangle", ...boxes.price, color: P.accent, radius: Math.floor(btnH / 2) });
    layers.push(text(copy.price, boxes.price, { size: W * 0.045, color: "#FFFFFF" }));
  }
  if (boxes.cta) {
    layers.push({ type: "rectangle", ...boxes.cta, color: P.btnBg, radius: Math.floor(btnH / 2) });
    layers.push(text(copy.cta, boxes.cta, { size: W * 0.042, color: P.btnText }));
  }

  // ---------- شريط التواصل ----------
  layers.push({ type: "rectangle", left: 0, top: ft, width: W, height: H - ft, color: P.ink, opacity: 0.09 });
  layers.push({ type: "rectangle", left: 0, top: ft, width: W, height: int(W * 0.005), color: P.accent });

  const { first, second } = contactRows(copy, language);
  const rowH = int(fh * 0.36);
  const colW = int(W * 0.45);
  const fsz = W * (tall ? 0.036 : 0.034);
  const col = (rows, x, align) =>
    rows.slice(0, 2).forEach((r, i) => {
      const top = int(ft + (rows.length > 1 ? fh * (0.1 + i * 0.42) : fh * 0.32));
      layers.push(text(r, clampBox({ left: x, top, width: colW, height: rowH }, W, H), { size: fsz, color: P.ink, align }));
    });
  col(first, rtl ? int(W * 0.95 - colW) : int(W * 0.05), startAlign);
  col(second, rtl ? int(W * 0.05) : int(W * 0.95 - colW), endAlign);

  return { width: W, height: H, format, backgroundColor: P.bg[1], layers };
}

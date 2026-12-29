/*
 * هوية المحل داخل التصميم نفسه (بدل طبقة سوداء فوق المنتج): شعار + اسم + وسائل تواصل مختارة في أنسب زاوية خالية،
 * ملصق سعر/خصم بلون الهوية، وزر طلب بلون الهوية. لا يخترع بيانات: يعرض فقط ما فعّله التاجر وما هو موجود.
 * brand = { name, logo?, accent?:"r,g,b", price?, oldPrice?, currency?, phone?, whatsapp?, instagram?, website?, show:{logo,name,price,order,phone,whatsapp,social,website} }
 */
import { rr } from "./fx.js";
import { F } from "./recipes.js";

const ease = (t) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;
const inter = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const lumOf = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
export const hueOf = (rgb) => { const [r, g, b] = rgb.split(",").map(Number).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 30; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return Math.round(((h * 60) + 360) % 360); };
export const accentLum = (rgb) => { const [r, g, b] = rgb.split(",").map(Number); return lumOf(r, g, b); };

/** لون الهوية من الشعار (بكسلات ملوّنة معتمة)؛ null إن كان رمادياً/شفافاً */
export function accentFromLogo(mk, logo) {
  if (!logo) return null; const s = 32, c = mk(s, s), x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(logo, 0, 0, s, s); const d = x.getImageData(0, 0, s, s).data; let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (mx - mn < 40) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  return n > 20 ? `${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)}` : null;
}
/** يضبط لون الهوية ليصلح كلون زر/ملصق (لا يكون شبه أسود ولا شبه أبيض) */
export const usableAccent = (rgb, fallback = "214,160,72") => { if (!rgb) return fallback; const l = accentLum(rgb); if (l > 0.12 && l < 0.88) return rgb; const [r, g, b] = rgb.split(",").map(Number), k = l <= 0.12 ? 2.4 : 0.55; return [r, g, b].map((v) => Math.round(Math.max(30, Math.min(235, v * k + (l <= 0.12 ? 40 : 0))))).join(","); };

const fnt = (ar, w, s) => `${w} ${s}px ${ar ? F.uiAr : F.ui}`;
function avgLum(c, x, y, w, h) { try { const d = c.getImageData(Math.max(0, x | 0), Math.max(0, y | 0), Math.max(2, w | 0), Math.max(2, h | 0)).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 16) { s += lumOf(d[i], d[i + 1], d[i + 2]); n++; } return s / Math.max(1, n); } catch { return 0.3; } }

const iso = (t) => `\u2066${t}\u2069`; // أرقام وروابط تبقى بترتيبها الصحيح داخل نص عربي
export function contactLines(b, ar) {
  const sh = b.show || {}, out = [];
  if (sh.whatsapp && b.whatsapp) out.push(`${ar ? "واتساب" : "WhatsApp"} ${iso(b.whatsapp)}`);
  if (sh.phone && b.phone) out.push(`${ar ? "اتصال" : "Call"} ${iso(b.phone)}`);
  if (sh.social && b.instagram) out.push(iso(`@${String(b.instagram).replace(/^@/, "")}`));
  if (sh.website && b.website) out.push(iso(String(b.website).replace(/^https?:\/\//, "").replace(/\/$/, "")));
  return out.slice(0, 3);
}
export const discountPct = (b) => { const p = parseFloat(b.price), o = parseFloat(b.oldPrice); return p > 0 && o > p ? Math.round((1 - p / o) * 100) : 0; };

/** occ = مستطيلات محجوزة {x0,y0,x1,y1}: العنوان + حدود المنتج + زر الطلب */
export function layoutBrand(ctx, b, occ) {
  const { W, H, ar, P, R: R0, mk } = ctx, K = 1.07, R = { x: R0.x - R0.w * (K - 1) / 2, y: R0.y - R0.h * (K - 1) / 2, w: R0.w * K, h: R0.h * K }, S = Math.min(W, H), sh = b.show || {}, m = S * 0.04, lines = contactLines(b, ar), hasMark = sh.logo !== false || sh.name !== false;
  // خريطة تغطية المنتج الفعلية (ألفا) بدقة 48×48 — أدق من مستطيل الحدود
  const N = 48, g = mk(N, N), gx = g.getContext("2d", { willReadFrequently: true }); gx.drawImage(P.sil || P.img, 0, 0, N, N); const al = gx.getImageData(0, 0, N, N).data;
  const cover = (r) => { let hit = 0, tot = 0; const x0 = Math.max(0, Math.floor(((r.x0 - R.x) / R.w) * N)), x1 = Math.min(N - 1, Math.ceil(((r.x1 - R.x) / R.w) * N)), y0 = Math.max(0, Math.floor(((r.y0 - R.y) / R.h) * N)), y1 = Math.min(N - 1, Math.ceil(((r.y1 - R.y) / R.h) * N)); for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { tot++; if (al[(j * N + i) * 4 + 3] > 40) hit++; } return tot ? hit / Math.max(1, (r.x1 - r.x0) * (r.y1 - r.y0) / (R.w * R.h) * N * N) : 0; };
  const ls = S * 0.085, pad = S * 0.028, mw = Math.min(W * 0.46, S * 0.5), mh = pad * 2 + (sh.logo !== false ? ls + S * 0.012 : 0) + (sh.name !== false ? S * 0.055 : 0) + lines.length * S * 0.046;
  const D = S * 0.21, spots = (w, h) => [["tl", m, m], ["tr", W - m - w, m], ["bl", m, H * 0.8 - h], ["br", W - m - w, H * 0.8 - h], ["ml", m, H * 0.5 - h / 2], ["mr", W - m - w, H * 0.5 - h / 2], ["tc", (W - w) / 2, m], ...(occ[1] && occ[1].y1 + h < H * 0.78 ? [["ul", m, occ[1].y1 + m * 0.3], ["ur", W - m - w, occ[1].y1 + m * 0.3]] : [])].map(([id, x, y]) => ({ id, x0: x, y0: y, x1: x + w, y1: y + h }));
  const score = (r, extra = []) => cover(r) * 4 + [...occ.slice(1), ...extra].reduce((s2, o) => s2 + 3 * inter(r, o) / Math.max(1, (r.x1 - r.x0) * (r.y1 - r.y0)), 0);
  let markR = null, priceR = null;
  if (hasMark) { let best = null; for (const k of [1, 0.82, 0.68]) { const c0 = spots(mw * k, mh).map((r) => ({ r, s: score(r) + (r.id[0] === "t" ? -0.03 : 0) + (r.id === "tc" ? 0.05 : 0) })).sort((a, b2) => a.s - b2.s)[0]; if (!best || c0.s < best.s - 0.02) best = c0; if (c0.s < 0.04) break; } markR = best.r; }
  if (false) markR = spots(mw, mh).map((r) => ({ r, s: score(r) + (r.id[0] === "t" ? -0.03 : 0) + (r.id === "tc" ? 0.05 : 0) })).sort((a, b2) => a.s - b2.s)[0].r;
  if (sh.price && b.price) priceR = spots(D * 1.1, D * 1.1).map((r) => ({ r, s: score(r, markR ? [markR] : []) + (r.id[0] === "m" ? 0.03 : 0) })).sort((a, b2) => a.s - b2.s)[0].r;
  return { markR, priceR, lines, S, m };
}

/** أسلوب عرض الهوية/السعر حسب نشاط المنتج: لا ملصق واحد لكل الفئات */
export const brandStyleFor = (cat) => ({ perfume_incense: "luxury", jewelry: "luxury", watches: "luxury", shoes_sport: "energy", auto_accessories: "energy", electronics: "tech", beverages: "warm", food_restaurant: "warm", sweets_dates: "warm" }[cat] || "plate");

const serif = (ar, w, s) => `${w} ${s}px ${ar ? F.serifAr : F.serifEn}`;
export function drawBrand(c, st, ctx, b, occ) {
  const { W, H, ar } = ctx, a = ease(st.ctaA ?? 1); if (a < 0.01) return;
  const lay = (ctx._brandLay ||= layoutBrand(ctx, b, occ)), { S } = lay, sh = b.show || {}, acc = b.accent || "214,160,72", v = b.style || "plate", dkA = accentLum(acc) > 0.6;
  const aMark = ease(a * 1.5), aPrice = ease((a - 0.2) * 1.6), aInfo = ease((a - 0.4) * 1.8);
  c.save(); c.direction = ar ? "rtl" : "ltr"; c.textBaseline = "alphabetic";
  if (lay.markR) {
    const r = lay.markR, w = r.x1 - r.x0, h = r.y1 - r.y0, bg = avgLum(c, r.x0, r.y0, w, h), dark = bg < 0.5, tx = dark ? "#ffffff" : "#17120d", cx = (r.x0 + r.x1) / 2, ls = S * 0.085;
    const dx = v === "energy" ? (1 - aMark) * S * 0.12 * (r.id.endsWith("r") ? 1 : -1) : 0, dy = v === "luxury" ? (1 - aMark) * S * 0.015 : v === "warm" ? (1 - aMark) * S * 0.03 : 0;
    c.save(); c.globalAlpha = aMark; c.translate(dx, dy);
    if (v === "plate" || v === "warm") { c.fillStyle = dark ? "rgba(10,8,6,0.34)" : "rgba(255,255,255,0.5)"; rr(c, r.x0, r.y0, w, h, S * (v === "warm" ? 0.05 : 0.03)); c.fill(); c.strokeStyle = `rgba(${acc},0.9)`; c.lineWidth = Math.max(2, S * 0.003); rr(c, r.x0, r.y0, w, h, S * (v === "warm" ? 0.05 : 0.03)); c.stroke(); }
    else if (v === "tech") { const L = S * 0.03; c.strokeStyle = `rgba(${acc},0.95)`; c.lineWidth = Math.max(2, S * 0.0035); for (const [px, py, sx, sy] of [[r.x0, r.y0, 1, 1], [r.x1, r.y0, -1, 1], [r.x0, r.y1, 1, -1], [r.x1, r.y1, -1, -1]]) { c.beginPath(); c.moveTo(px, py + sy * L); c.lineTo(px, py); c.lineTo(px + sx * L, py); c.stroke(); } c.fillStyle = dark ? "rgba(6,14,28,0.4)" : "rgba(255,255,255,0.72)"; c.fillRect(r.x0, r.y0, w, h); }
    else if (v === "energy") { c.fillStyle = `rgb(${acc})`; const sk = h * 0.18; c.beginPath(); c.moveTo(r.x0 + sk, r.y0); c.lineTo(r.x1, r.y0); c.lineTo(r.x1 - sk, r.y1); c.lineTo(r.x0, r.y1); c.closePath(); c.globalAlpha = aMark * 0.92; c.fill(); c.globalAlpha = aMark; }
    const onAcc = v === "energy"; const tcol = onAcc ? (dkA ? "#17120d" : "#ffffff") : tx;
    let y = r.y0 + S * 0.028;
    if (sh.logo !== false) { if (b.logo) { const q = Math.min(2.2, b.logo.width / b.logo.height), lw = ls * q, lh = ls, k = Math.min(1, (w * 0.7) / lw); c.drawImage(b.logo, cx - lw * k / 2, y, lw * k, lh * k); y += lh * k + S * 0.012; } else { c.fillStyle = onAcc ? (dkA ? "#17120d" : "#fff") : `rgb(${acc})`; c.beginPath(); c.arc(cx, y + ls / 2, ls / 2, 0, Math.PI * 2); c.fill(); c.fillStyle = onAcc ? `rgb(${acc})` : dkA ? "#17120d" : "#fff"; c.font = fnt(true, 700, ls * 0.55); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText([...String(b.name || "").trim()][0] || "", cx, y + ls * 0.53); c.textBaseline = "alphabetic"; y += ls + S * 0.012; } }
    if (sh.name !== false && b.name) { let fs = S * 0.04; const mk2 = () => (v === "luxury" ? serif(ar, 600, fs) : fnt(ar, v === "energy" ? 800 : 700, fs)); c.font = mk2(); if (v === "luxury" && !ar) c.letterSpacing = fs * 0.14 + "px"; while (c.measureText(b.name).width > w * 0.9 && fs > S * 0.022) { fs *= 0.92; c.font = mk2(); } c.fillStyle = tcol; c.textAlign = "center"; c.fillText(v === "luxury" && !ar ? String(b.name).toUpperCase() : b.name, cx, y + fs * 0.95); c.letterSpacing = "0px"; y += fs * 1.35; if (v === "luxury") { c.fillStyle = `rgba(${acc},0.9)`; c.fillRect(cx - w * 0.14, y - fs * 0.15, w * 0.28, Math.max(1.5, S * 0.002)); y += fs * 0.35; } }
    c.globalAlpha = aMark * aInfo; let cf = S * 0.033; c.font = fnt(ar, 500, cf); const mxw = Math.max(0, ...lay.lines.map((t) => c.measureText(t).width)); if (mxw > w * 0.92) { cf *= (w * 0.92) / mxw; c.font = fnt(ar, 500, cf); } c.fillStyle = onAcc ? tcol : dark ? "rgba(255,255,255,0.9)" : "rgba(23,18,13,0.88)"; c.textAlign = "center"; for (const t of lay.lines) { c.fillText(t, cx, y + S * 0.032); y += S * 0.046; }
    c.restore();
  }
  if (lay.priceR) {
    const r = lay.priceR, D = r.x1 - r.x0, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, pct = discountPct(b), cur = b.currency || (ar ? "د.إ" : "AED"), pr = String(b.price);
    c.save(); c.globalAlpha = aPrice; const bgl = avgLum(c, r.x0, r.y0, D, D), darkBg = bgl < 0.5, txt = darkBg ? "#fff" : "#17120d";
    if (v === "luxury") { // سعر أنيق: بلا ملصق؛ على الخلفية الفاتحة يُغمَّق الذهب ويُضاف توهج أبيض خفيف لتبقى الأرقام مقروءة على الهاتف
      const lift = (1 - aPrice) * S * 0.02, gc = darkBg ? acc : acc.split(",").map((n) => Math.round(+n * 0.5)).join(","); c.translate(cx, cy + lift); c.textAlign = "center"; c.textBaseline = "alphabetic"; let fs = D * 0.4; c.font = serif(ar, 700, fs); while (c.measureText(pr).width > D * 0.98 && fs > D * 0.16) { fs *= 0.92; c.font = serif(ar, 700, fs); }
      if (!darkBg) { c.shadowColor = "rgba(255,255,255,0.9)"; c.shadowBlur = S * 0.012; } else { c.shadowColor = "rgba(0,0,0,0.5)"; c.shadowBlur = S * 0.01; }
      c.fillStyle = `rgb(${gc})`; c.fillText(pr, 0, 0); c.font = serif(ar, 600, D * 0.17); c.fillText(cur, 0, D * 0.22); c.shadowBlur = 0; c.fillStyle = `rgba(${gc},0.9)`; c.fillRect(-D * 0.34, -fs * 1.0, D * 0.68, Math.max(2, S * 0.0025)); c.fillRect(-D * 0.34, D * 0.31, D * 0.68, Math.max(2, S * 0.0025));
      if (pct) { c.font = serif(ar, 700, D * 0.16); c.fillStyle = txt; c.direction = "ltr"; c.fillText(`-${pct}%`, 0, D * 0.5); }
    } else if (v === "energy") { // شريحة مائلة تنزلق من الجانب + انفجار خصم
      const bw = D * 1.1, bh = D * 0.55, sk = bh * 0.3, side = (r.id.endsWith("r") ? 1 : -1); c.translate(cx + (1 - aPrice) * D * 0.9 * side, cy + (pct ? bh * 0.3 : 0)); c.rotate(-0.07);
      c.fillStyle = `rgb(${acc})`; c.shadowColor = "rgba(0,0,0,0.35)"; c.shadowBlur = S * 0.02; c.beginPath(); c.moveTo(-bw / 2 + sk, -bh / 2); c.lineTo(bw / 2, -bh / 2); c.lineTo(bw / 2 - sk, bh / 2); c.lineTo(-bw / 2, bh / 2); c.closePath(); c.fill(); c.shadowBlur = 0;
      c.fillStyle = dkA ? "#17120d" : "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; let fs = bh * 0.62; c.font = fnt(ar, 800, fs); const lim = pct ? 0.56 : 0.78; while (c.measureText(`${pr} ${cur}`).width > bw * lim && fs > bh * 0.22) { fs *= 0.92; c.font = fnt(ar, 800, fs); } c.fillText(`${pr} ${cur}`, pct ? -bw * 0.12 : 0, 0);
      if (pct) { c.fillStyle = dkA ? "#fff" : "#17120d"; c.beginPath(); c.moveTo(bw / 2, -bh * 0.5); for (let k = 0; k < 16; k++) { const ang = (k / 16) * Math.PI * 2, rad = k % 2 ? bh * 0.4 : bh * 0.58; c.lineTo(bw / 2 - bh * 0.5 + Math.cos(ang) * rad, -bh * 0.62 + Math.sin(ang) * rad); } c.closePath(); c.fill(); c.fillStyle = dkA ? "#17120d" : "#fff"; c.font = fnt(false, 800, bh * 0.27); c.direction = "ltr"; c.fillText(`-${pct}%`, bw / 2 - bh * 0.5, -bh * 0.62); }
    } else if (v === "tech") { // وسم بأقواس HUD يظهر بكتابة تدريجية
      const L = D * 0.12, bw = D * 1.05, bh = D * 0.6; c.translate(cx, cy); c.strokeStyle = `rgba(${acc},0.95)`; c.lineWidth = Math.max(2, S * 0.0035); c.fillStyle = darkBg ? "rgba(6,14,28,0.5)" : "rgba(255,255,255,0.78)"; c.fillRect(-bw / 2, -bh / 2, bw, bh); for (const [px, py, sx, sy] of [[-bw / 2, -bh / 2, 1, 1], [bw / 2, -bh / 2, -1, 1], [-bw / 2, bh / 2, 1, -1], [bw / 2, bh / 2, -1, -1]]) { c.beginPath(); c.moveTo(px, py + sy * L); c.lineTo(px, py); c.lineTo(px + sx * L, py); c.stroke(); }
      c.beginPath(); c.rect(-bw / 2, -bh / 2, bw * aPrice, bh); c.clip(); c.fillStyle = darkBg ? `rgb(${acc})` : "#0f1b33"; c.textAlign = "center"; c.textBaseline = "middle"; let fs = bh * 0.55; c.font = fnt(false, 700, fs); const t2 = `${pr} ${cur}`; while (c.measureText(t2).width > bw * 0.86 && fs > bh * 0.22) { fs *= 0.92; c.font = fnt(false, 700, fs); } c.fillText(t2, 0, -bh * 0.04); if (pct) { c.font = fnt(false, 600, bh * 0.2); c.fillStyle = darkBg ? "#fff" : "#0f1b33"; c.direction = "ltr"; c.fillText(`-${pct}%`, 0, bh * 0.36); }
    } else { // plate / warm: ملصق دائري مائل
      const pop = 0.6 + 0.4 * Math.min(1, aPrice * 1.4) + Math.sin(Math.min(1, aPrice) * Math.PI) * 0.08;
      c.translate(cx, cy); c.rotate(-0.12); c.scale(pop, pop); c.shadowColor = "rgba(0,0,0,0.35)"; c.shadowBlur = S * 0.03; c.shadowOffsetY = S * 0.008; c.fillStyle = `rgb(${acc})`; c.beginPath(); c.arc(0, 0, D * 0.4, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0; c.shadowOffsetY = 0;
      c.strokeStyle = dkA ? "rgba(23,18,13,0.55)" : "rgba(255,255,255,0.75)"; c.lineWidth = Math.max(2, S * 0.0035); c.setLineDash([S * 0.012, S * 0.01]); c.beginPath(); c.arc(0, 0, D * 0.36, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
      c.fillStyle = dkA ? "#17120d" : "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; let fs = D * 0.3; c.font = fnt(ar, 800, fs); while (c.measureText(pr).width > D * 0.62 && fs > D * 0.14) { fs *= 0.92; c.font = fnt(ar, 800, fs); } c.fillText(pr, 0, -D * 0.02); c.font = fnt(ar, 700, D * 0.16); c.fillText(cur, 0, D * 0.2);
      if (pct) { const bw = D * 0.5, bh = D * 0.2; c.fillStyle = dkA ? "#17120d" : "#fff"; rr(c, D * 0.02, -D * 0.52, bw, bh, bh / 2); c.fill(); c.fillStyle = dkA ? "#fff" : `rgb(${acc})`; c.font = fnt(ar, 800, D * 0.13); c.direction = "ltr"; c.fillText(`-${pct}%`, D * 0.02 + bw / 2, -D * 0.52 + bh / 2); }
    }
    c.restore();
  }
  c.restore();
}

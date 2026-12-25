/*
 * شريط المعلومات العام (ميزات + سعر) حسب اختيار التاجر: يُرسم أسفل الإطار فوق أي وصفة، والمحرك يحجز له مساحة
 * (يرفع زر الدعوة والمنتج) كي لا يتداخل مع شيء. لا يخترع شيئاً: يعرض فقط ما كتبه التاجر.
 */
export const reserveFor = (o, kind) => ((o.price || (o.features && o.features.length)) ? (kind === "land" ? 0.15 : kind === "tall" ? 0.095 : 0.115) : 0);
const FONT = (ar, bold = true) => (ar ? `${bold ? 700 : 400} 20px "ZahlaArabicBold","ZahlaEnglishBold",sans-serif` : `${bold ? 700 : 400} 20px "ZahlaEnglishBold","ZahlaArabicBold",sans-serif`);
export function drawInfo(c, st, ctx, o) {
  const { W, H, ar, kind, pal } = ctx, res = reserveFor(o, kind); if (!res) return;
  const a = Math.max(0, Math.min(1, st.ctaA ?? 1)); if (a < 0.01) return;
  const h = H * res * 0.8, y0 = H - h - H * 0.022, m = W * 0.045, cur = o.currency || (ar ? "د.إ" : "AED");
  c.save(); c.globalAlpha = a; c.textBaseline = "middle"; c.direction = ar ? "rtl" : "ltr";
  const g = c.createLinearGradient(0, y0 - h * 0.3, 0, H); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.35, "rgba(8,8,10,0.62)"); g.addColorStop(1, "rgba(8,8,10,0.82)"); c.fillStyle = g; c.fillRect(0, y0 - h * 0.3, W, H - y0 + h * 0.3);
  const cy = y0 + h / 2, acc = `rgb(${pal?.accent || "230,190,110"})`;
  // السعر على جهة البداية (يمين في العربية)، الميزات على الجهة الأخرى
  let priceW = 0;
  if (o.price) {
    const ps = Math.min(h * 0.62, W * (kind === "land" ? 0.045 : 0.07)); c.font = FONT(ar).replace("20px", `${ps}px`);
    const txt = `${o.price} ${cur}`; priceW = c.measureText(txt).width; const px = ar ? W - m : m;
    c.textAlign = ar ? "right" : "left"; c.fillStyle = acc; c.fillText(txt, px, cy);
    if (o.oldPrice) { const os = ps * 0.5; c.font = FONT(ar, false).replace("20px", `${os}px`); const ot = `${o.oldPrice}`, ow = c.measureText(ot).width, ox = ar ? px - priceW - os * 0.6 : px + priceW + os * 0.6; c.fillStyle = "rgba(255,255,255,0.6)"; c.textAlign = ar ? "right" : "left"; c.fillText(ot, ox, cy); const x1 = ar ? ox - ow : ox; c.strokeStyle = "rgba(255,255,255,0.6)"; c.lineWidth = Math.max(1, os * 0.07); c.beginPath(); c.moveTo(x1, cy + os * 0.05); c.lineTo(x1 + ow, cy - os * 0.05); c.stroke(); priceW += os * 0.6 + ow; }
  }
  const feats = (o.features || []).slice(0, 3);
  if (feats.length) {
    const fs = Math.min(h * 0.36, W * 0.036), avail = W - m * 2 - (priceW ? priceW + m : 0); c.font = FONT(ar, false).replace("20px", `${fs}px`);
    let items = feats.map((f) => ({ f, w: c.measureText(f).width + fs * 1.6 })), tot = items.reduce((s, i) => s + i.w, 0) + fs * 0.5 * (items.length - 1);
    while (tot > avail && items.length > 1) { items.pop(); tot = items.reduce((s, i) => s + i.w, 0) + fs * 0.5 * (items.length - 1); }
    const gap = priceW ? priceW + m : 0; let x = ar ? W - m - gap : m + gap;
    for (const it of items) {
      const w = Math.min(it.w, avail), x0 = ar ? x - w : x;
      c.fillStyle = "rgba(255,255,255,0.12)"; c.beginPath(); c.roundRect ? c.roundRect(x0, cy - fs * 0.9, w, fs * 1.8, fs * 0.9) : c.rect(x0, cy - fs * 0.9, w, fs * 1.8); c.fill();
      c.fillStyle = "#fff"; c.textAlign = "center"; c.fillText(it.f, x0 + w / 2, cy + fs * 0.04);
      x += ar ? -(w + fs * 0.5) : w + fs * 0.5;
    }
  }
  c.restore();
}

/*
 * مشهد ختام بهوية المتجر (نموذج المرحلة 1 — غير موصول بالمنتج بعد).
 * يقرأ فقط ما يختاره التاجر عبر مفاتيح show؛ لا يخترع بيانات ولا يُظهر وسائل تواصل تلقائياً.
 * brand = { name, logo?: canvas|img, price?, oldPrice?, currency?, phone?, whatsapp?, instagram?, website?, accent?: "r,g,b", show: {...} }
 */
import { rr, fitBox } from "./fx.js";
import { F } from "./recipes.js";

/** لون الهوية من الشعار (متوسّط البكسلات المعتمة غير الرمادية) — محلي بلا خدمات */
export function accentFromLogo(mk, logo) {
  if (!logo) return null; const s = 32, c = mk(s, s), x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(logo, 0, 0, s, s); const d = x.getImageData(0, 0, s, s).data; let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (mx - mn < 40) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  return n > 20 ? `${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)}` : null;
}
const font = (ar, w, s) => `${w} ${s}px ${ar ? F.uiAr : F.ui}`;
function mark(c, mk, brand, cx, cy, size, accent) { // الشعار، أو حرف أول داخل دائرة عند عدم وجوده
  if (brand.logo) { const r = brand.logo.width / brand.logo.height, w = r >= 1 ? size : size * r, h = r >= 1 ? size / r : size; c.drawImage(brand.logo, cx - w / 2, cy - h / 2, w, h); return; }
  c.save(); c.fillStyle = `rgb(${accent})`; c.beginPath(); c.arc(cx, cy, size / 2, 0, Math.PI * 2); c.fill(); c.fillStyle = "#fff"; c.font = font(true, 700, size * 0.5); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText([...brand.name.trim()][0] || "", cx, cy + size * 0.03); c.restore();
}
/** variant: "center" | "split" | "bar". a = 0..1 ظهور تدريجي. يرسم فوق إطار الفيديو الأخير. */
export function drawEndCard(c, mk, W, H, brand, { variant = "center", a = 1, lang = "ar", cta = "" } = {}) {
  const ar = lang === "ar", sh = brand.show || {}, accent = brand.accent || "230,190,120", ease = 1 - (1 - Math.min(1, a)) ** 3, S = Math.min(W, H);
  c.save(); c.globalAlpha = ease; c.direction = ar ? "rtl" : "ltr";
  const lines = []; // معلومات اختيارية (فقط ما فعّله التاجر وما هو موجود فعلاً)
  if (sh.price && brand.price) lines.push({ t: `${brand.price} ${brand.currency || ""}`.trim(), big: true });
  if (sh.order && cta) lines.push({ t: cta, cta: true });
  const contacts = []; if (sh.whatsapp && brand.whatsapp) contacts.push(`${ar ? "واتساب" : "WhatsApp"}  ${brand.whatsapp}`); if (sh.phone && brand.phone) contacts.push(`${ar ? "اتصال" : "Call"}  ${brand.phone}`); if (sh.social && brand.instagram) contacts.push(`@${brand.instagram.replace(/^@/, "")}`); if (sh.website && brand.website) contacts.push(brand.website.replace(/^https?:\/\//, ""));
  const nameSz = S * (variant === "bar" ? 0.045 : 0.065), logoSz = S * (variant === "bar" ? 0.1 : 0.2);
  if (variant === "center") {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "rgba(8,6,5,0.78)"); g.addColorStop(1, "rgba(8,6,5,0.92)"); c.fillStyle = g; c.fillRect(0, 0, W, H);
    let y = H * 0.3; if (sh.logo !== false) { mark(c, mk, brand, W / 2, y, logoSz, accent); y += logoSz * 0.85; }
    if (sh.name !== false) { c.fillStyle = "#fff"; c.font = font(ar, 700, nameSz); c.textAlign = "center"; c.textBaseline = "alphabetic"; c.fillText(brand.name, W / 2, y + nameSz * 0.6); y += nameSz * 1.5; }
    c.fillStyle = `rgb(${accent})`; c.fillRect(W / 2 - S * 0.06, y, S * 0.12, Math.max(2, S * 0.004)); y += S * 0.05;
    for (const l of lines) { if (l.cta) { const s = S * 0.04, tw = (c.font = font(ar, 700, s), c.measureText(l.t).width), pw = tw + s * 2.6; c.fillStyle = `rgb(${accent})`; rr(c, W / 2 - pw / 2, y, pw, s * 2.1, s * 1.05); c.fill(); c.fillStyle = "#14100c"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(l.t, W / 2, y + s * 1.05); y += s * 3; } else { c.fillStyle = `rgb(${accent})`; c.font = font(ar, 800, S * 0.07); c.textAlign = "center"; c.textBaseline = "alphabetic"; c.fillText(l.t, W / 2, y + S * 0.06); y += S * 0.11; } }
    c.fillStyle = "rgba(255,255,255,0.85)"; c.font = font(ar, 500, S * 0.03); c.textAlign = "center"; c.textBaseline = "alphabetic"; for (const t of contacts) { c.fillText(t, W / 2, y + S * 0.03); y += S * 0.05; }
  } else if (variant === "split") {
    const g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, `rgba(${accent},0.96)`); g.addColorStop(1, "rgba(14,11,9,0.97)"); c.fillStyle = "#0e0b09"; c.fillRect(0, 0, W, H); c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.lineTo(W * 0.52, 0); c.lineTo(W * 0.4, H); c.lineTo(0, H); c.fill();
    const lx = ar ? W * 0.22 : W * 0.22; let y = H * 0.38; if (sh.logo !== false) { mark(c, mk, brand, lx, y, logoSz * 0.9, "20,16,12"); y += logoSz * 0.7; }
    if (sh.name !== false) { c.fillStyle = "#fff"; c.font = font(ar, 800, nameSz * 0.9); c.textAlign = "center"; c.textBaseline = "alphabetic"; c.fillText(brand.name, lx, y + nameSz * 0.5); }
    let ry = H * 0.3; const rx = W * 0.72; c.textAlign = "center"; for (const l of lines) { if (l.cta) { const s = S * 0.036, tw = (c.font = font(ar, 700, s), c.measureText(l.t).width), pw = tw + s * 2.6; c.fillStyle = `rgb(${accent})`; c.beginPath(); c.moveTo(rx - pw / 2 + s * 0.6, ry); c.lineTo(rx + pw / 2, ry); c.lineTo(rx + pw / 2 - s * 0.6, ry + s * 2.1); c.lineTo(rx - pw / 2, ry + s * 2.1); c.fill(); c.fillStyle = "#14100c"; c.textBaseline = "middle"; c.fillText(l.t, rx, ry + s * 1.05); ry += s * 3.2; } else { c.fillStyle = `rgb(${accent})`; c.font = font(ar, 800, S * 0.065); c.textBaseline = "alphabetic"; c.fillText(l.t, rx, ry + S * 0.06); ry += S * 0.11; } }
    c.fillStyle = "rgba(255,255,255,0.85)"; c.font = font(ar, 500, S * 0.028); c.textBaseline = "alphabetic"; for (const t of contacts) { c.fillText(t, rx, ry + S * 0.03); ry += S * 0.048; }
  } else { // bar: شريط سفلي فوق آخر لقطة (يبقي المنتج ظاهراً)
    const bh = H * (contacts.length > 1 ? 0.2 : 0.16), y0 = H - bh; c.fillStyle = "rgba(10,8,6,0.9)"; c.fillRect(0, y0, W, bh); c.fillStyle = `rgb(${accent})`; c.fillRect(0, y0, W, Math.max(3, S * 0.005));
    let x = ar ? W - S * 0.05 : S * 0.05; const dir = ar ? -1 : 1; if (sh.logo !== false) { mark(c, mk, brand, x + dir * logoSz / 2, y0 + bh / 2, logoSz, accent); x += dir * (logoSz + S * 0.03); }
    c.textAlign = ar ? "right" : "left"; c.textBaseline = "alphabetic"; if (sh.name !== false) { c.fillStyle = "#fff"; c.font = font(ar, 700, nameSz); c.fillText(brand.name, x, y0 + bh * 0.42); }
    c.fillStyle = "rgba(255,255,255,0.85)"; c.font = font(ar, 500, S * 0.026); contacts.forEach((t, i) => c.fillText(t, x, y0 + bh * 0.66 + i * S * 0.04)); const pr = lines.find((l) => l.big); if (pr) { c.textAlign = ar ? "left" : "right"; c.fillStyle = `rgb(${accent})`; c.font = font(ar, 800, S * 0.06); c.fillText(pr.t, ar ? S * 0.05 : W - S * 0.05, y0 + bh * 0.55); }
  }
  c.restore();
}

import "server-only";
import sharp from "sharp";
import { rgbToHsl } from "./util";

/*
 * تحليل المنتج المقصوص: اللون الغالب، الإضاءة، حيادية اللون، النسبة الباعية.
 * كله حسابات محلية على صورة مصغّرة (لا خدمات خارجية).
 */
export async function analyzeProduct(pngBuffer, size = null) {
  const { data, info } = await sharp(pngBuffer)
    .resize({ width: 64, height: 64, fit: "inside" })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const meta = size || (await sharp(pngBuffer).metadata());
  const w = meta.width, h = meta.height;
  const bins = new Float64Array(12); // 30 درجة لكل خانة
  let n = 0, sumL = 0, sumS = 0, minL = 1, maxL = 0, rr = 0, gg = 0, bb = 0;
  const Ls = [];
  for (let i = 0; i < info.width * info.height; i++) {
    const a = data[i * 4 + 3];
    if (a < 200) continue;
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const [hh, s, l] = rgbToHsl(r, g, b);
    n++; sumL += l; sumS += s; rr += r; gg += g; bb += b;
    Ls.push(l);
    if (s > 0.18 && l > 0.12 && l < 0.92) bins[Math.floor(hh / 30) % 12] += s * (1 - Math.abs(l - 0.5));
  }
  if (n < 20) {
    return { width: w, height: h, aspect: w / h, luminance: 0.5, saturation: 0, hue: 250, neutral: true, dark: false, light: false, contrastSpread: 0, coverage: 0 };
  }
  // ملف القاعدة: عرض أدنى 5% من المنتج ومركزها (لظل التلامس الواقعي) + فراغ شفاف سفلي إن وُجد
  const IW = info.width, IH = info.height;
  let bottomRow = -1;
  for (let y = IH - 1; y >= 0 && bottomRow < 0; y--) for (let x = 0; x < IW; x++) if (data[(y * IW + x) * 4 + 3] >= 128) { bottomRow = y; break; }
  let bx0 = IW, bx1 = -1;
  for (let y = Math.max(0, bottomRow - 2); y <= bottomRow; y++) for (let x = 0; x < IW; x++) if (data[(y * IW + x) * 4 + 3] >= 128) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; }
  const base = bx1 >= bx0 && bottomRow >= 0
    ? { w: (bx1 - bx0 + 1) / IW, cx: (bx0 + bx1 + 1) / 2 / IW - 0.5, gap: (IH - 1 - bottomRow) / IH }
    : { w: 0.6, cx: 0, gap: 0 };
  Ls.sort((a, b) => a - b);
  const lum = sumL / n;
  const sat = sumS / n;
  let best = 0;
  for (let i = 1; i < 12; i++) if (bins[i] > bins[best]) best = i;
  const total = bins.reduce((a, b) => a + b, 0);
  const strong = total > 0 && bins[best] / total > 0.25 && sat > 0.14;
  // الصبغة: متوسط خانة الفائزة والجارتين (أنعم)
  const hue = strong ? ((best * 30 + 15) % 360) : null;
  return {
    width: w, height: h, aspect: w / h,
    luminance: lum,
    saturation: sat,
    hue,
    neutral: !strong,
    dark: lum < 0.28,
    light: lum > 0.74,
    contrastSpread: Ls[Math.floor(n * 0.95)] - Ls[Math.floor(n * 0.05)],
    avgRgb: [rr / n, gg / n, bb / n],
    coverage: n / (info.width * info.height),
    base,
  };
}

/*
 * تحليل بكسلات المنتج (خالص، بلا اعتماد على Canvas/Node): يعمل في المتصفح وNode بنفس النتيجة.
 * data = RGBA (Uint8ClampedArray|Buffer) لصورة مصغّرة، يُحسب فقط على البكسلات المعتمة (alpha>200) إن وُجد قصّ.
 */
const rgb2hsl = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; return [h, s, l]; };
const hex = (r, g, b) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

/** اسم اللون (عربي/إنجليزي) من HSL */
export function colorName(h, s, l) {
  if (l < 0.14) return { ar: "أسود", en: "black", key: "black" };
  if (l > 0.9 && s < 0.25) return { ar: "أبيض", en: "white", key: "white" };
  if (s < 0.12) return l > 0.68 ? { ar: "فضي", en: "silver", key: "silver" } : { ar: "رمادي", en: "gray", key: "gray" };
  if (h >= 15 && h < 45 && l < 0.4) return { ar: "بني", en: "brown", key: "brown" };
  if (h >= 38 && h < 52 && s > 0.45 && l > 0.4 && l < 0.7) return { ar: "ذهبي", en: "gold", key: "gold" };
  const tbl = [[15, "أحمر", "red"], [40, "برتقالي", "orange"], [70, "أصفر", "yellow"], [165, "أخضر", "green"], [200, "تركوازي", "teal"], [255, "أزرق", "blue"], [290, "بنفسجي", "purple"], [335, "وردي", "pink"], [361, "أحمر", "red"]];
  const e = tbl.find(([m]) => h < m); return { ar: e[1], en: e[2], key: e[2] };
}

/** ألوان المنتج المهيمنة (حتى k) بتجميع HSL خشن؛ تستثني الشفاف */
export function dominantColors(data, w, h, k = 3) {
  const bins = new Map(); let n = 0;
  for (let i = 0; i < w * h; i++) {
    const o = i * 4; if (data[o + 3] < 200) continue; n++;
    const [hh, s, l] = rgb2hsl(data[o], data[o + 1], data[o + 2]);
    const key = s < 0.12 || l < 0.14 || l > 0.9 ? `n${Math.min(3, Math.floor(l * 4))}` : `c${Math.floor(hh / 20)}_${Math.floor(l * 3)}`;
    let b = bins.get(key); if (!b) bins.set(key, (b = { n: 0, r: 0, g: 0, b: 0 })); b.n++; b.r += data[o]; b.g += data[o + 1]; b.b += data[o + 2];
  }
  if (!n) return [];
  const out = [...bins.values()].sort((a, b) => b.n - a.n).map((b) => { const r = b.r / b.n, g = b.g / b.n, bl = b.b / b.n, [hh, s, l] = rgb2hsl(r, g, bl); return { hex: hex(r, g, bl), share: +(b.n / n).toFixed(3), ...colorName(hh, s, l), hue: Math.round(hh) }; });
  const merged = []; for (const c of out) { const m = merged.find((x) => x.key === c.key); if (m) m.share = +(m.share + c.share).toFixed(3); else merged.push({ ...c }); }
  return merged.filter((c) => c.share >= 0.06).slice(0, k);
}

/** حدّة الصورة: تباين لابلاسيان (على الرمادي) ضمن بكسلات المنتج عند 128px؛ معايرة على 5 منتجات: حاد ≈2000–10000، غبش 2× ≈400–900، غبش 4× ≈50–100. العتبة 350 */
export function sharpness(data, w, h) {
  const L = new Float32Array(w * h), M = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { const o = i * 4; L[i] = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]; M[i] = data[o + 3] > 200 ? 1 : 0; }
  let s = 0, s2 = 0, c = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!M[i] || !M[i - 1] || !M[i + 1] || !M[i - w] || !M[i + w]) continue; const v = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - w] - L[i + w]; s += v; s2 += v * v; c++; }
  if (c < 50) return { value: null, samples: c };
  return { value: +(s2 / c - (s / c) ** 2).toFixed(1), samples: c };
}

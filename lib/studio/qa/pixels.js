/*
 * أدوات بكسلات نقية (بلا DOM ولا Canvas) لبوابة الجودة. تعمل على كائن { data: RGBA, width, height }
 * فتُختبر في Node وفي المتصفح بالكود نفسه.
 */
export const lum = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
export const relLum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const contrastRatio = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

/** نسبة مئوية من مصفوفة (تُرتَّب نسخة) */
export function percentile(arr, p) {
  if (!arr.length) return 0;
  const a = Float32Array.from(arr).sort();
  return a[Math.min(a.length - 1, Math.max(0, Math.round(p * (a.length - 1))))];
}

/** مسافة تقريبية (chamfer 3-4) إلى أقرب بكسل يحقق isTarget، بالبكسل */
export function distanceTo(img, isTarget) {
  const { width: w, height: h } = img, n = w * h, INF = 1e9;
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = isTarget(i) ? 0 : INF;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + 1);
    if (y > 0) { v = Math.min(v, d[i - w] + 1); if (x > 0) v = Math.min(v, d[i - w - 1] + 1.41); if (x < w - 1) v = Math.min(v, d[i - w + 1] + 1.41); }
    d[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; let v = d[i];
    if (x < w - 1) v = Math.min(v, d[i + 1] + 1);
    if (y < h - 1) { v = Math.min(v, d[i + w] + 1); if (x < w - 1) v = Math.min(v, d[i + w + 1] + 1.41); if (x > 0) v = Math.min(v, d[i + w - 1] + 1.41); }
    d[i] = v;
  }
  return d;
}

/** مكوّنات متصلة (4-جوار) لقناع Uint8Array. يرجع { label, comps:[{area,x0,y0,x1,y1}] } (الرقم 1..n) */
export function components(mask, w, h) {
  const label = new Int32Array(w * h), comps = [null], stack = new Int32Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || label[s]) continue;
    const id = comps.length; let sp = 0, area = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    stack[sp++] = s; label[s] = id;
    while (sp) {
      const i = stack[--sp], x = i % w, y = (i / w) | 0; area++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && mask[i - 1] && !label[i - 1]) { label[i - 1] = id; stack[sp++] = i - 1; }
      if (x < w - 1 && mask[i + 1] && !label[i + 1]) { label[i + 1] = id; stack[sp++] = i + 1; }
      if (y > 0 && mask[i - w] && !label[i - w]) { label[i - w] = id; stack[sp++] = i - w; }
      if (y < h - 1 && mask[i + w] && !label[i + w]) { label[i + w] = id; stack[sp++] = i + w; }
    }
    comps.push({ area, x0, y0, x1, y1 });
  }
  return { label, comps };
}

/** تصغير بمتوسط الصندوق إلى عرض أقصى (للتسريع). يرجع كائناً بنفس الشكل */
export function downscale(img, maxSide) {
  const { width: w, height: h, data } = img, k = Math.max(w, h) / maxSide;
  if (k <= 1) return img;
  const nw = Math.max(1, Math.round(w / k)), nh = Math.max(1, Math.round(h / k)), out = new Uint8ClampedArray(nw * nh * 4);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const sx0 = Math.floor(x * w / nw), sx1 = Math.max(sx0 + 1, Math.floor((x + 1) * w / nw)), sy0 = Math.floor(y * h / nh), sy1 = Math.max(sy0 + 1, Math.floor((y + 1) * h / nh));
    let r = 0, g = 0, b = 0, a = 0, c = 0;
    for (let yy = sy0; yy < sy1; yy++) for (let xx = sx0; xx < sx1; xx++) { const i = (yy * w + xx) * 4, al = data[i + 3]; r += data[i] * al; g += data[i + 1] * al; b += data[i + 2] * al; a += al; c++; }
    const o = (y * nw + x) * 4; out[o] = a ? r / a : 0; out[o + 1] = a ? g / a : 0; out[o + 2] = a ? b / a : 0; out[o + 3] = a / c;
  }
  return { data: out, width: nw, height: nh };
}

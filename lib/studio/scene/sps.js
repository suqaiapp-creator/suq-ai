/* يقرأ المقاس الفعلي للترميز من SPS داخل avcC (مصدر الحقيقة لدقة H.264، بخلاف ما يكتبه الـ muxer في الترويسة). يرجع {w,h} أو null. */
function rbsp(bytes) { const o = []; for (let i = 0; i < bytes.length; i++) { if (i >= 2 && bytes[i] === 3 && bytes[i - 1] === 0 && bytes[i - 2] === 0) continue; o.push(bytes[i]); } return o; }
export function spsSizeFromAvcC(avcC) {
  try {
    const b = avcC instanceof ArrayBuffer ? new Uint8Array(avcC) : new Uint8Array(avcC.buffer, avcC.byteOffset, avcC.byteLength);
    if (b[0] !== 1 || (b[5] & 0x1f) < 1) return null;
    const len = (b[6] << 8) | b[7]; return spsSize(b.subarray(8, 8 + len));
  } catch { return null; }
}
export function spsSize(nal) {
  const d = rbsp(nal); let p = 8; // بعد ترويسة NAL (بايت واحد)
  const bit = () => { const v = (d[p >> 3] >> (7 - (p & 7))) & 1; p++; return v; };
  const u = (n) => { let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | bit(); return v; };
  const ue = () => { let z = 0; while (bit() === 0 && z < 32) z++; return z ? (1 << z) - 1 + u(z) : 0; };
  const se = () => { const k = ue(); return k & 1 ? (k + 1) >> 1 : -(k >> 1); };
  const profile = u(8); u(8); u(8); ue();
  let chroma = 1;
  if ([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135].includes(profile)) {
    chroma = ue(); if (chroma === 3) u(1); ue(); ue(); u(1); if (u(1)) return null; // قوائم scaling غير مدعومة هنا
  }
  ue(); const poc = ue();
  if (poc === 0) ue(); else if (poc === 1) { u(1); se(); se(); const n = ue(); for (let i = 0; i < n; i++) se(); }
  ue(); u(1); const wm = ue(), hm = ue(), fmo = u(1); if (!fmo) u(1); u(1);
  let cl = 0, cr = 0, ct = 0, cb = 0; if (u(1)) { cl = ue(); cr = ue(); ct = ue(); cb = ue(); }
  const cux = chroma === 0 ? 1 : chroma === 3 ? 1 : 2, cuy = (chroma === 1 ? 2 : 1) * (2 - fmo);
  return { w: (wm + 1) * 16 - (cl + cr) * cux, h: (2 - fmo) * (hm + 1) * 16 - (ct + cb) * cuy };
}

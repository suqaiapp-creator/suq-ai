// Shared helpers for the on-device TTS engines.
export function splitSentences(text, maxLen = 200) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (!raw) return [];
  const sents = raw.split(/(?<=[.!?؟…\n])\s+/u).filter(Boolean);
  const out = [];
  for (let s of sents) {
    while (s.length > maxLen) {
      let cut = Math.max(s.lastIndexOf("،", maxLen), s.lastIndexOf(",", maxLen), s.lastIndexOf(" ", maxLen));
      if (cut < maxLen * 0.4) cut = maxLen;
      out.push(s.slice(0, cut + 1).trim()); s = s.slice(cut + 1).trim();
    }
    if (s) out.push(s);
  }
  return out;
}
export function concatPcm(parts, sampleRate, gapSec = 0.12) {
  const gap = Math.round(sampleRate * gapSec);
  let n = 0; parts.forEach((p, i) => { n += p.length + (i ? gap : 0); });
  const out = new Float32Array(n); let o = 0;
  parts.forEach((p, i) => { if (i) o += gap; out.set(p, o); o += p.length; });
  return out;
}

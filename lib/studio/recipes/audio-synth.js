/*
 * موسيقى ومؤثرات مولَّدة برمجياً بالكامل (لا ملفات صوت ولا عينات طرف ثالث → لا ترخيص مطلوب).
 * buildAudio({mood, total, bounds, trans, duck:[{start,end}]}) → {L,R} Float32 @44.1k. duck = نوافذ خفض الموسيقى لتعليق صوتي لاحقاً.
 */
export const SR = 44100;
const TAU = Math.PI * 2, mtof = (m) => 440 * 2 ** ((m - 69) / 12);
function rngF(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const MOODS = {
  perfume: { bpm: 72, root: 57, chords: [[0, 3, 7, 12], [-4, 0, 3, 8], [-2, 2, 5, 9], [-7, -4, 0, 3]], pad: 0.9, lead: "chime", bass: 0.0, pulse: 0 },
  neon: { bpm: 112, root: 45, chords: [[0, 7, 12, 15], [-4, 3, 8, 12], [-2, 5, 10, 14], [-5, 2, 7, 12]], pad: 0.35, lead: "arp", bass: 0.9, pulse: 1 },
  jewel: { bpm: 64, root: 60, chords: [[0, 4, 7, 11], [-3, 0, 4, 9], [-5, -1, 2, 7], [0, 4, 7, 14]], pad: 1.0, lead: "chime", bass: 0.0, pulse: 0 },
  pop: { bpm: 124, root: 48, chords: [[0, 4, 7, 12], [5, 9, 12, 16], [-3, 0, 4, 9], [7, 11, 14, 19]], pad: 0.25, lead: "arp", bass: 1.0, pulse: 1 },
  home: { bpm: 82, root: 53, chords: [[0, 4, 7, 11], [5, 9, 12, 16], [-3, 0, 4, 7], [7, 11, 14, 17]], pad: 0.6, lead: "pluck", bass: 0.3, pulse: 0.2 },
  food: { bpm: 92, root: 52, chords: [[0, 4, 7, 12], [5, 9, 12, 16], [7, 11, 14, 19], [0, 4, 7, 12]], pad: 0.4, lead: "pluck", bass: 0.5, pulse: 0.4 },
};
/** نمط الإخراج → مزاج موسيقي مناسب (لا موسيقى واحدة لكل شيء) */
export const MOOD_OF = { studio: "perfume", luxespot: "jewel", showcase: "jewel", editorial: "home", minimal: "home", architect: "home", tabletop: "food", sunlit: "food", bokehnight: "home", pop: "pop", splitcolor: "pop", billboard: "pop", dynamic: "neon", neontech: "neon", photo: "home", marble: "jewel", cafe: "food", street: "pop", pastel: "home", sale: "pop", catalog: "neon", steam: "food", fresh: "food" };
export const BPM = Object.fromEntries(Object.entries(MOODS).map(([k, v]) => [k, v.bpm]));
export function buildAudio({ mood = "perfume", total = 15, bounds = [], trans = [], duck = [], seed = 7 }) {
  const N = Math.ceil(total * SR), L = new Float32Array(N), R = new Float32Array(N), M = MOODS[MOOD_OF[mood] || mood] || MOODS.perfume, rnd = rngF(seed), beat = 60 / M.bpm, bar = beat * 4;
  const add = (t, v, pan = 0) => { const i = Math.round(t * SR); if (i < 0 || i >= N) return; L[i] += v * (1 - Math.max(0, pan)); R[i] += v * (1 + Math.min(0, pan)); };
  const tone = (t0, dur, f, amp, o = {}) => { const a = o.a ?? 0.01, r = o.r ?? 0.2, h = o.h || [1], pan = o.pan || 0, vib = o.vib || 0; const n = Math.floor((dur + r) * SR); let ph = 0; for (let k = 0; k < n; k++) { const t = k / SR; const env = Math.min(1, t / a) * (t < dur ? 1 : Math.max(0, 1 - (t - dur) / r)) * (o.decay ? Math.exp(-t * o.decay) : 1); ph += (TAU * (f * (1 + vib * Math.sin(t * 5.2)))) / SR; let v = 0; for (let j = 0; j < h.length; j++) v += h[j] * Math.sin(ph * (j + 1)); add(t0 + t, v * env * amp, pan); } };
  const noise = (t0, dur, amp, fn, pan = 0) => { const n = Math.floor(dur * SR); let lp = 0, lp2 = 0; for (let k = 0; k < n; k++) { const u = k / n, env = fn(u), x = rnd() * 2 - 1; lp += (x - lp) * 0.22; lp2 += (lp - lp2) * 0.22; add(t0 + k / SR, (o_hp(x, lp2, u) ) * env * amp, pan); } };
  const o_hp = (x, lp2, u) => lp2 * (1 - u) + (x - lp2) * u * 0.6; // يميل للحدّة مع الزمن (رايزر/ووش)
  const bars = Math.ceil(total / bar);
  for (let b = 0; b < bars; b++) {
    const ch = M.chords[b % 4], t0 = b * bar;
    for (const [i, iv] of ch.entries()) tone(t0, bar, mtof(M.root + 12 + iv), 0.05 * M.pad, { a: 0.5, r: 0.8, h: [1, 0.3, 0.1], pan: (i - 1.5) * 0.25, vib: 0.002 });
    if (M.bass) for (let q = 0; q < 4; q++) tone(t0 + q * beat, beat * 0.8, mtof(M.root + ch[0] - 12), 0.16 * M.bass, { a: 0.005, r: 0.1, h: [1, 0.5, 0.2], decay: 2.2 });
    if (M.lead === "arp") for (let s = 0; s < 8; s++) tone(t0 + s * beat / 2, beat * 0.4, mtof(M.root + 24 + ch[s % 4]), 0.045, { a: 0.004, r: 0.12, h: [1, 0.4], decay: 5, pan: s % 2 ? 0.4 : -0.4 });
    if (M.lead === "chime") for (let s = 0; s < 3; s++) tone(t0 + beat * (s * 1.5 + 0.5), 0.3, mtof(M.root + 24 + ch[(s + 1) % 4]), 0.05, { a: 0.003, r: 1.2, h: [1, 0.25, 0.08, 0.04], decay: 1.6, pan: s - 1 > 0 ? 0.5 : -0.5 });
    if (M.lead === "pluck") for (let s = 0; s < 6; s++) tone(t0 + s * beat * 0.66, beat * 0.5, mtof(M.root + 12 + ch[s % 4]), 0.08, { a: 0.003, r: 0.2, h: [1, 0.6, 0.3, 0.15], decay: 6, pan: s % 2 ? 0.3 : -0.3 });
    if (M.pulse) for (let q = 0; q < 8; q++) noise(t0 + q * beat / 2, 0.05, 0.05 * M.pulse * (q % 2 ? 0.7 : 1), (u) => (1 - u) ** 2, q % 2 ? 0.3 : -0.3);
  }
  // مؤثرات: وووش عند كل انتقال، رايزر قبل الإغلاق، ضربة ختام، تلألؤ عند الافتتاح
  for (let b = 0; b < bounds.length - 1; b++) { const t = bounds[b] - 0.2, k = trans[b] || "cross";
    if (k === "flash" || k === "glow") { noise(Math.max(0, t - 0.1), 0.5, 0.09, (u) => Math.sin(u * Math.PI), 0); tone(Math.max(0, t - 0.05), 0.12, mtof(M.root - 12), 0.22, { a: 0.01, r: 0.7, h: [1, 0.4], decay: 4 }); }
    else if (k === "iris" || k === "dip") { for (let i = 0; i < 4; i++) tone(Math.max(0, t - 0.1) + i * 0.07, 0.05, mtof(M.root + 36 + [0, 4, 7, 12][i]), 0.04, { a: 0.002, r: 0.6, h: [1, 0.2], decay: 5, pan: i % 2 ? 0.5 : -0.5 }); noise(Math.max(0, t - 0.2), 0.5, 0.1, (u) => Math.sin(u * Math.PI), 0); }
    else noise(Math.max(0, t - 0.15), k === "whip" ? 0.45 : 0.7, k === "whip" ? 0.3 : 0.22, (u) => Math.sin(u * Math.PI) ** 1.5, b % 2 ? 0.5 : -0.5); }
  const tEnd = bounds[bounds.length - 2] ?? total - 4; noise(tEnd - 1.1, 1.1, 0.16, (u) => u * u);
  tone(tEnd + 0.15, 0.1, mtof(M.root - 12), 0.4, { a: 0.003, r: 0.9, h: [1, 0.4], decay: 3.5 });
  for (let i = 0; i < 5; i++) tone(0.35 + i * 0.09, 0.05, mtof(M.root + 36 + [0, 4, 7, 12, 16][i]), 0.035, { a: 0.002, r: 0.5, h: [1, 0.2], decay: 5, pan: i % 2 ? 0.5 : -0.5 });
  // دَكّ للتعليق الصوتي لاحقاً + إدخال/إخراج + تطبيع إلى ‎-3dBFS
  const g = new Float32Array(N).fill(1); for (const d of duck) for (let i = Math.floor(d.start * SR); i < Math.min(N, Math.floor(d.end * SR)); i++) g[i] = 0.3; { const a = 1 - Math.exp(-1 / (0.06 * SR)), r = 1 - Math.exp(-1 / (0.35 * SR)); let y = 1; for (let i = 0; i < N; i++) { y += (g[i] - y) * (g[i] < y ? a : r); g[i] = y; } } // خفض سلس: هجوم 60ms، تحرير 350ms
  let sm = 1; for (let i = 0; i < N; i++) { sm += (g[i] - sm) * 0.0005; const t = i / SR, f = Math.min(1, t / 0.6) * Math.min(1, (total - t) / 1.2); L[i] *= sm * f; R[i] *= sm * f; }
  let pk = 0; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); const k = pk ? 0.708 / pk : 1; for (let i = 0; i < N; i++) { L[i] = Math.tanh(L[i] * k * 1.1) / Math.tanh(1.1); R[i] = Math.tanh(R[i] * k * 1.1) / Math.tanh(1.1); }
  return { L, R };
}
export function toWav(L, R) { const N = L.length, b = Buffer.alloc(44 + N * 4); b.write("RIFF", 0); b.writeUInt32LE(36 + N * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(N * 4, 40); for (let i = 0; i < N; i++) { b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4); b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4); } return b; }

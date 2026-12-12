import { trimSilence } from "../../lib/studio/voice/plan.js";
const sr = 22050, x = new Float32Array(sr * 2);
for (let i = Math.round(sr * 0.25); i < Math.round(sr * 1.5); i++) x[i] = 0.5 * Math.sin(i / 10);
const d = trimSilence(x, sr).length / sr; const ok = Math.abs(d - 1.35) < 0.02;
console.log(ok ? "OK  " : "FAIL", "trim: duration", d.toFixed(3), "(expected ≈1.35 = 1.25 speech + 2×0.05 pad)");
const z = trimSilence(new Float32Array(100), sr); console.log(z.length === 100 ? "OK  " : "FAIL", "all-silent input untouched");
process.exit(ok && z.length === 100 ? 0 : 1);

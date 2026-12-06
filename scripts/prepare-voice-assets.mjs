// يُنسخ عند البناء/التطوير: ملفات WASM للتعليق الصوتي من node_modules إلى public/tts/vendor (غير مُلتزَم بها في git).
// لا شبكة ولا تنزيل: المصدر حزم npm مثبّتة بنسخ محددة في package.json.
import { copyFileSync, mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public/tts/vendor");
const need = [
  ["node_modules/onnxruntime-web/dist/ort.wasm.min.mjs", "ort/ort.wasm.min.mjs"],
  ["node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs", "ort/ort-wasm-simd-threaded.mjs"],
  ["node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm", "ort/ort-wasm-simd-threaded.wasm"],
  ["node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.wasm", "piper/piper_phonemize.wasm"],
  ["node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.data", "piper/piper_phonemize.data"],
];
let missing = 0;
for (const [src, dst] of need) {
  const from = join(root, src), to = join(out, dst);
  if (!existsSync(from)) { console.warn("[voice-assets] missing:", src); missing++; continue; }
  mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to);
}
// piper_phonemize.js (Emscripten MODULARIZE، سكربت كلاسيكي) → وحدة ES لتُستورد داخل Worker من نوع module
const pj = join(root, "node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.js");
if (existsSync(pj)) {
  mkdirSync(join(out, "piper"), { recursive: true });
  writeFileSync(join(out, "piper/piper_phonemize.mjs"), readFileSync(pj, "utf8") + "\nexport default createPiperPhonemize;\n");
} else { console.warn("[voice-assets] missing piper_phonemize.js"); missing++; }
console.log(missing ? `[voice-assets] done with ${missing} missing file(s) — local voices will be unavailable` : "[voice-assets] ok");
process.exit(0); // لا نفشل البناء: الأصوات المحلية ميزة اختيارية

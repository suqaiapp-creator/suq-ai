/*
 * سجل محركات الصوت. كل محرك يعلن قدراته فعلياً؛ المحرك لا يُستخدم لشيء لم يعلنه.
 * الواجهة: { id, label, available(), caps, voices, style(styleName)->{voice-agnostic params}, synthBatch(jobs)->results }
 * jobs: [{ text, voice, speed, pause_ms, out }]. كل الأصوات تجريبية وغير معتمدة للإنتاج.
 */
import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const KK_MODEL = process.env.ZAHLA_KOKORO_DIR || "/tmp/zr/kk/model", KK_LIB = process.env.ZAHLA_KOKORO_LIB || "/tmp/zr/kk/lib";
export const kokoro = {
  id: "kokoro", label: "Kokoro-82M (ONNX int8) — تجريبي",
  license: { code: "Apache-2.0", weights: "Apache-2.0", voices: "مجمّعة من بيانات مفتوحة/غير محمية حسب مؤلف النموذج (تحقق قانوني مطلوب)", outputs: "لا قيود معلنة على المخرجات في بطاقة النموذج" },
  caps: { langs: ["en"], genders: ["male", "female"], styles: ["luxury", "energetic", "calm", "natural"], speed: true, pauses: true, pitch: false, expressionTags: false },
  voices: { en: { male: ["am_michael", "am_adam"], female: ["af_bella", "af_sarah", "af_nicole"] } },
  // الأسلوب يُترجَم لسرعة/وقفات فقط (النموذج لا يدعم تحكماً مباشراً بالنبرة)
  style: (s) => ({ luxury: { speed: 0.92, pause_ms: 420, bar_ms: 520 }, energetic: { speed: 1.08, pause_ms: 170, bar_ms: 260 }, calm: { speed: 0.9, pause_ms: 480, bar_ms: 560 }, natural: { speed: 1.0, pause_ms: 280, bar_ms: 380 } })[s] || { speed: 1, pause_ms: 280, bar_ms: 380 },
  available: () => fs.existsSync(path.join(KK_MODEL, "model_quantized.onnx")) && fs.existsSync(KK_LIB),
  synthBatch(jobs) {
    const cfgPath = path.join(path.dirname(jobs[0].out), `.kk_${process.pid}.json`);
    fs.writeFileSync(cfgPath, JSON.stringify({ model_dir: KK_MODEL, lib_dir: KK_LIB, jobs }));
    const r = spawnSync("python3", [path.join(HERE, "../py/kokoro_worker.py"), cfgPath], { encoding: "utf8", maxBuffer: 1 << 26 }); fs.unlinkSync(cfgPath);
    if (r.status !== 0) throw new Error("kokoro worker failed: " + (r.stderr || "").slice(-300));
    return JSON.parse(r.stdout.trim().split("\n").pop());
  },
};
export const emiratiVits = {
  id: "emirati_vits", label: "Emirati VITS male (vadimbelsky) — لم يُشغَّل",
  license: { code: "Apache-2.0 (NeMo fork مطلوب)", weights: "Apache-2.0", voices: "غير موثّقة: لا مصدر بيانات ولا موافقة متحدث", outputs: "غير مذكورة" },
  caps: { langs: ["ar-ae", "ar-gulf", "en"], genders: ["male"], styles: ["natural"], speed: null, pauses: null, pitch: false, expressionTags: false },
  voices: { "ar-ae": { male: ["emirati_male"] } },
  available: () => false, unavailableReason: "ckpt 998MB + torch + NeMo fork + pynini؛ المساحة الحرة ~100MB ولا torch/NeMo في البيئة (التثبيت مرفوض). يحتاج جهاز اختبار أكبر.",
  style: () => ({}), synthBatch() { throw new Error("emirati_vits unavailable: " + this.unavailableReason); },
};
export const silent = { id: "silent", label: "بدون صوت", caps: { langs: ["*"], genders: [], styles: [] }, available: () => true, style: () => ({}), synthBatch: () => [] };
export const ENGINES = { kokoro, emirati_vits: emiratiVits, silent };
/** اختيار المحرك: أول محرك متاح يدعم اللغة والجنس والأسلوب؛ وإلا null مع أسباب. */
export function chooseEngine({ lang, gender, style, prefer }) {
  const why = []; const order = prefer ? [prefer, ...Object.keys(ENGINES).filter((k) => k !== prefer)] : Object.keys(ENGINES);
  for (const id of order) { const e = ENGINES[id]; if (id === "silent") continue;
    if (!e.caps.langs.includes(lang)) { why.push(`${id}: لا يدعم ${lang}`); continue; }
    if (!e.caps.genders.includes(gender)) { why.push(`${id}: لا يدعم ${gender}`); continue; }
    if (!e.available()) { why.push(`${id}: غير متاح — ${e.unavailableReason || "غير مثبّت"}`); continue; }
    return { engine: e, why, styleUsed: e.caps.styles.includes(style) ? style : e.caps.styles[0] }; }
  return { engine: null, why };
}

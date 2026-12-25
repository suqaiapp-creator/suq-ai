import "server-only";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

/*
 * قصّ دقيق اختياري: BiRefNet-lite 512 (ترخيص MIT، يعمل محلياً على CPU، بلا رسوم لكل عملية).
 * لا يستبدل u2netp: يُستدعى فقط عند طلب التاجر "قصّ دقيق" ومع ZAHLA_PRECISE_CUTOUT=1 ووجود ملف النموذج.
 * أي فشل (غير مفعّل، النموذج غير موجود، ذاكرة، مهلة، قناع فارغ) يُرجع سبباً صريحاً ويعود المسار الأساسي — لا فشل صامت.
 */
const MODEL_PATH = path.join(process.cwd(), "lib/templates/models/birefnet-lite-512/model.onnx");
const SIZE = 512, TIMEOUT_MS = 12000, RSS_LIMIT = 1400 * 1024 * 1024;
let sessionP = null;

export function preciseCutoutStatus() {
  if (process.env.ZAHLA_PRECISE_CUTOUT !== "1") return { ok: false, reason: "precise_disabled" };
  if (!fs.existsSync(MODEL_PATH)) return { ok: false, reason: "precise_model_missing" };
  return { ok: true };
}

async function getSession() {
  if (!sessionP) sessionP = (async () => {
    const ort = await import("onnxruntime-node");
    const session = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(MODEL_PATH)), { executionProviders: ["cpu"], graphOptimizationLevel: "all", intraOpNumThreads: 2, interOpNumThreads: 1 });
    return { ort, session };
  })().catch((e) => { sessionP = null; throw e; });
  return sessionP;
}

/** يرجع { data, size } أو يرمي خطأً بسبب واضح */
export async function segmentPrecise(rgba, w, h) {
  const st = preciseCutoutStatus(); if (!st.ok) throw new Error(st.reason);
  if (process.memoryUsage().rss > RSS_LIMIT) throw new Error("precise_memory_guard");
  const { ort, session } = await getSession();
  const rgb = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } }).removeAlpha().resize(SIZE, SIZE, { fit: "fill" }).raw().toBuffer();
  const px = SIZE * SIZE, t = new Float32Array(px * 3), mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
  for (let i = 0; i < px; i++) for (let c = 0; c < 3; c++) t[c * px + i] = (rgb[i * 3 + c] / 255 - mean[c]) / std[c];
  let timer;
  const out = await Promise.race([
    session.run({ [session.inputNames[0]]: new ort.Tensor("float32", t, [1, 3, SIZE, SIZE]) }),
    new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("precise_timeout")), TIMEOUT_MS); }),
  ]).finally(() => clearTimeout(timer));
  const d = out[session.outputNames[0]].data;
  const mask = Buffer.alloc(px); let fg = 0;
  for (let i = 0; i < px; i++) { const p = 1 / (1 + Math.exp(-d[i])); mask[i] = Math.round(p * 255); if (p > 0.5) fg++; }
  if (fg / px < 0.01) throw new Error("precise_empty_mask"); // النموذج لم يرَ منتجاً بارزاً (مثل نبتة أمام سياج)
  return { data: mask, size: SIZE };
}

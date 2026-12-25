// تقييم M5: BiRefNet-lite (MIT) مقابل u2netp الحالي على صور حقيقية. محلي، بلا خدمة خارجية. الاستخدام: node scripts/m5-eval.mjs <photos dir> <out dir>
import { register } from "node:module"; import { pathToFileURL } from "node:url"; import path from "node:path"; import fs from "node:fs"; import { performance } from "node:perf_hooks";
register(pathToFileURL(path.resolve("scripts/lib/scene-loader.mjs")).href);
const [, , IN, OUT] = process.argv; fs.mkdirSync(OUT, { recursive: true });
const sharp = (await import("sharp")).default; const ort = await import("onnxruntime-node");
const { cutoutProduct } = await import("../lib/studio/cutout.js");
const sess = await ort.InferenceSession.create(fs.readFileSync("lib/templates/models/birefnet-lite-512/model.onnx"), { executionProviders: ["cpu"], intraOpNumThreads: 2 });
async function birefnetMask(rgba, w, h) {
  const rgb = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } }).removeAlpha().resize(512, 512, { fit: "fill" }).raw().toBuffer();
  const px = 512 * 512, t = new Float32Array(px * 3), mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
  for (let i = 0; i < px; i++) for (let c = 0; c < 3; c++) t[c * px + i] = (rgb[i * 3 + c] / 255 - mean[c]) / std[c];
  const out = await sess.run({ input_image: new ort.Tensor("float32", t, [1, 3, 512, 512]) });
  const d = out[sess.outputNames[0]].data; const m = Buffer.alloc(px);
  for (let i = 0; i < px; i++) m[i] = Math.round(255 / (1 + Math.exp(-d[i])));
  return { data: m, size: 512 };
}
const rows = [];
for (const f of fs.readdirSync(IN).filter((x) => /\.(jpe?g|png|webp)$/i.test(x))) {
  const buf = fs.readFileSync(path.join(IN, f));
  const t0 = performance.now(); const a = await cutoutProduct(buf); const tA = performance.now() - t0;
  const t1 = performance.now(); const b = await cutoutProduct(buf, { segmenter: birefnetMask }); const tB = performance.now() - t1;
  const rss = Math.round(process.memoryUsage().rss / 1048576);
  const comp = async (r) => sharp({ create: { width: 540, height: 720, channels: 3, background: "#7a7a7a" } }).composite([{ input: await sharp(r.buffer).resize(540, 720, { fit: "inside" }).png().toBuffer(), gravity: "center" }]).jpeg().toBuffer();
  const orig = await sharp(buf).rotate().resize(540, 720, { fit: "contain", background: "#fff" }).jpeg().toBuffer();
  await sharp({ create: { width: 1620, height: 720, channels: 3, background: "#fff" } }).composite([{ input: orig, left: 0, top: 0 }, { input: await comp(a), left: 540, top: 0 }, { input: await comp(b), left: 1080, top: 0 }]).jpeg({ quality: 88 }).toFile(path.join(OUT, path.parse(f).name + "_cmp.jpg"));
  rows.push({ f, u2netp: { ms: Math.round(tA), reason: a.reason }, birefnet: { ms: Math.round(tB), reason: b.reason }, rssMB: rss });
}
console.log(JSON.stringify(rows, null, 1));

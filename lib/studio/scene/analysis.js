import "server-only";
import sharp from "sharp";
import { analyzeRaw } from "./analysis-core";

/*
 * تحليل المنتج المقصوص: اللون الغالب، الإضاءة، حيادية اللون، النسبة الباعية.
 * كله حسابات محلية على صورة مصغّرة (لا خدمات خارجية).
 */
export async function analyzeProduct(pngBuffer, size = null) {
  const { data, info } = await sharp(pngBuffer)
    .resize({ width: 64, height: 64, fit: "inside" })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const meta = size || (await sharp(pngBuffer).metadata());
  const w = meta.width, h = meta.height;
  return analyzeRaw(data, info, w, h);
}

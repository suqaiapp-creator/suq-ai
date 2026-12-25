import test from "node:test"; import assert from "node:assert/strict";
import { dominantColors, sharpness, colorName } from "../lib/studio/analysis/pixels.js";
import { analyzeProduct, suggestFeatures, rankCategories } from "../lib/studio/analysis/product.js";
const solid = (w, h, [r, g, b], a = 255) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) d.set([r, g, b, a], i * 4); return d; };
const noise = (w, h) => { const d = new Uint8ClampedArray(w * h * 4); let s = 7; for (let i = 0; i < w * h; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; const v = s % 256; d.set([v, v, v, 255], i * 4); } return d; };
test("color names", () => { assert.equal(colorName(0, 0.8, 0.5).key, "red"); assert.equal(colorName(0, 0, 0.05).key, "black"); assert.equal(colorName(45, 0.7, 0.55).key, "gold"); });
test("dominant colors ignore transparent", () => { const d = solid(40, 40, [200, 30, 30]); for (let i = 0; i < 800; i++) d[i * 4 + 3] = 0; const c = dominantColors(d, 40, 40); assert.equal(c[0].key, "red"); assert.ok(c[0].share > 0.9); });
test("sharpness: flat < noisy", () => { assert.ok(sharpness(solid(64, 64, [90, 90, 90]), 64, 64).value < 1); assert.ok(sharpness(noise(64, 64), 64, 64).value > 1000); });
test("category from merchant text only; unknown asks confirmation", () => {
  assert.equal(analyzeProduct({ name: "عطر عود ملكي" }).category.id, "perfume_incense");
  const g = analyzeProduct({ name: "منتج رقم 7" }); assert.equal(g.category.needsConfirm, true); assert.ok(g.quality.issues.some((i) => i.code === "need_category"));
  assert.equal(analyzeProduct({ name: "منتج رقم 7", forceCategory: "watches" }).category.needsConfirm, false);
});
test("features come only from merchant description, short, deduped, no price phrases", () => {
  const r = suggestFeatures("ثبات طويل، تغليف هدية، ثبات طويل، السعر 450 درهم، عبوة 100 مل. هذه جملة طويلة جدا جدا لا تصلح كشارة صغيرة");
  assert.deepEqual(r.suggested.map((x) => x.text), ["ثبات طويل", "تغليف هدية", "عبوة 100 مل"]); assert.equal(r.tooLong.length, 1);
  assert.equal(suggestFeatures("").suggested.length, 0);
});
test("claims flagged as advisory, not removed", () => { const r = suggestFeatures("الأفضل في السوق، جودة عالية"); assert.equal(r.suggested[0].advisory, true); assert.equal(r.suggested[1].advisory, false); });
test("quality issues: low res, blur, edge", () => {
  const a = analyzeProduct({ name: "ساعة", imgW: 400, imgH: 500, sharp: { value: 5 }, cutQ: { ok: false, reason: "cut touches image top" }, an: { luminance: 0.5, coverage: 0.5 } }).quality;
  for (const c of ["low_res", "blurry", "cut_edge"]) assert.ok(a.issues.some((i) => i.code === c), c); assert.ok(a.score < 50);
  assert.equal(analyzeProduct({ name: "ساعة", imgW: 1200, imgH: 1200, sharp: { value: 3000 }, an: { luminance: 0.5, coverage: 0.4 } }).quality.score, 100);
});
test("no network / paid imports", async () => { const fs = await import("node:fs"); for (const f of ["pixels", "product"]) assert.ok(!/openai|runway|fetch\(/i.test(fs.readFileSync(new URL(`../lib/studio/analysis/${f}.js`, import.meta.url), "utf8"))); });
test("rankCategories gives alternatives", () => assert.ok(rankCategories({ name: "ساعة ذهب" }).length >= 2));

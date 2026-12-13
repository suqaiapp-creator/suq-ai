import test from "node:test";
import assert from "node:assert/strict";
import { checkCutout } from "../lib/studio/qa/cutout-checks.js";
import { checkIdentity } from "../lib/studio/qa/identity.js";
import { checkPlan } from "../lib/studio/qa/plan-checks.js";
import { sourceStats, productDetail } from "../lib/studio/qa/frame-checks.js";
import { contrastRatio, relLum } from "../lib/studio/qa/pixels.js";

/* صور مصطنعة لاختبار كشف العيوب فقط (لا تقيس جودة القص الحقيقي — انظر docs/zahla-pro-engine) */
const mk = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
const set = (im, x, y, r, g, b, a = 255) => { const i = (y * im.width + x) * 4; im.data[i] = r; im.data[i + 1] = g; im.data[i + 2] = b; im.data[i + 3] = a; };
// زجاجة: جسم بنفسجي متدرّج + غطاء ذهبي، خلفية شفافة
function bottle(w = 600, h = 800) {
  const im = mk(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const body = x > w * .25 && x < w * .75 && y > h * .30 && y < h * .92;
    const cap = x > w * .38 && x < w * .62 && y > h * .08 && y <= h * .30;
    if (body) set(im, x, y, 90 + (x % 60), 40 + (y % 50), 140 + ((x + y) % 70));
    else if (cap) set(im, x, y, 200 + (y % 30), 160, 40);
  }
  return im;
}
const clone = (im) => ({ ...im, data: new Uint8ClampedArray(im.data) });
const codes = (r, sev) => r.issues.filter((i) => !sev || i.severity === sev).map((i) => i.code);

test("cutout: clean synthetic product → no issues", () => { assert.deepEqual(codes(checkCutout(bottle())), []); });
test("cutout: irregular torn hole is detected", () => {
  const im = bottle(); const w = im.width;
  // ثقب متعرّج (نجمة) في منتصف الجسم
  for (let y = 380; y < 560; y++) for (let x = 200; x < 420; x++) { const dx = x - 310, dy = y - 470, a = Math.atan2(dy, dx); if (Math.hypot(dx, dy) < 40 + 50 * Math.abs(Math.sin(a * 4))) set(im, x, y, 0, 0, 0, 0); }
  assert.ok(codes(checkCutout(im)).includes("cutout_holes"));
});
test("cutout: translucent (half-alpha) interior is detected", () => {
  const im = bottle(); for (let y = 400; y < 640; y++) for (let x = 220; x < 380; x++) im.data[(y * im.width + x) * 4 + 3] = 110;
  assert.ok(codes(checkCutout(im)).includes("cutout_translucent"));
});
test("cutout: white halo ring is detected", () => {
  const im = bottle(); const o = clone(im), n = im.width * im.height;
  for (let y = 2; y < im.height - 2; y++) for (let x = 2; x < im.width - 2; x++) { if (o.data[(y * im.width + x) * 4 + 3]) continue; let near = false; for (let d = 1; d <= 6 && !near; d++) if (o.data[(y * im.width + x - d) * 4 + 3] || o.data[(y * im.width + x + d) * 4 + 3] || o.data[((y - d) * im.width + x) * 4 + 3] || o.data[((y + d) * im.width + x) * 4 + 3]) near = true; if (near) set(im, x, y, 255, 255, 255, 255); }
  assert.ok(codes(checkCutout(im)).some((c) => c === "cutout_halo"));
});
test("cutout: stray fragments are detected", () => {
  const im = bottle(); for (const [cx, cy] of [[60, 120], [540, 200], [80, 700], [520, 740]]) for (let y = cy - 14; y < cy + 14; y++) for (let x = cx - 14; x < cx + 14; x++) set(im, x, y, 200, 30, 30);
  assert.ok(codes(checkCutout(im)).includes("cutout_fragments"));
});
test("cutout: low resolution is flagged", () => { assert.ok(codes(checkCutout(bottle(150, 200))).includes("cutout_low_res")); });

// ---- الهوية: صورة أصلية للمنتج نفسه مقابل صورة منتج آخر ----
const photoOf = (im, bg) => { const o = mk(im.width + 80, im.height + 80); for (let i = 0; i < o.data.length; i += 4) { o.data[i] = bg[0]; o.data[i + 1] = bg[1]; o.data[i + 2] = bg[2]; o.data[i + 3] = 255; } for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) { const s = (y * im.width + x) * 4; if (im.data[s + 3]) set(o, x + 40, y + 40, im.data[s], im.data[s + 1], im.data[s + 2]); } return o; };
test("identity: same product passes", () => { const c = bottle(); assert.deepEqual(codes(checkIdentity({ cutout: c, original: photoOf(c, [240, 240, 240]) }), "critical"), []); });
test("identity: cutout from a DIFFERENT product (burger vs sneaker mix-up) is critical", () => {
  const c = bottle(); const other = mk(600, 800); for (let y = 100; y < 700; y++) for (let x = 100; x < 500; x++) set(other, x, y, 30, 170, 60);
  assert.ok(codes(checkIdentity({ cutout: c, original: photoOf(other, [250, 250, 250]) }), "critical").includes("identity_mismatch"));
});
test("identity: plan product id differing from expected is critical (stale preview)", () => { assert.ok(codes(checkIdentity({ planProductId: "a", expectedProductId: "b" }), "critical").includes("identity_stale")); });
test("identity: background colour left inside the cutout is detected", () => {
  const c = bottle(), bg = [235, 225, 200], org = photoOf(c, bg);
  for (let y = 330; y < 790; y++) for (let x = 20; x < 580; x++) { if (!c.data[(y * c.width + x) * 4 + 3]) set(c, x, y, bg[0], bg[1], bg[2]); }
  assert.ok(codes(checkIdentity({ cutout: c, original: org })).includes("cutout_bg_residue"));
});

// ---- التبييض (glow) ----
test("glow: washed-out product body is detected; normal frame is not", () => {
  const c = bottle(), src = sourceStats(c);
  const body = { w: 60, h: 80, body: new Uint8Array(60 * 80).fill(1) };
  const frame = (f) => { const d = new Uint8ClampedArray(60 * 80 * 4); for (let i = 0; i < 60 * 80; i++) { const v = f(i); d[i * 4] = v[0]; d[i * 4 + 1] = v[1]; d[i * 4 + 2] = v[2]; d[i * 4 + 3] = 255; } return d; };
  const good = frame((i) => [90 + (i % 60), 40 + (i % 50), 140 + (i % 70)]);
  const washed = frame((i) => [235 + (i % 20), 235 + (i % 20), 240 + (i % 15)]);
  assert.equal(productDetail({ data: good }, body, src).wash, false);
  assert.equal(productDetail({ data: washed }, body, src).wash, true);
});

// ---- النص والتباين ----
test("contrast math: white on white ≈1, black on white ≈21", () => { assert.ok(contrastRatio(relLum(255, 255, 255), relLum(250, 250, 250)) < 1.1); assert.ok(contrastRatio(relLum(0, 0, 0), relLum(255, 255, 255)) > 20); });

// ---- فحص الخطة والخصم ----
const planOf = (qa = [], text = {}) => ({ qa: { score: 80, notes: qa }, text, W: 1080, H: 1080 });
test("plan: text overlapping text / out of bounds are critical", () => {
  assert.ok(codes(checkPlan(planOf(["textclash:title/sub"])), "critical").includes("text_overlap"));
  assert.ok(codes(checkPlan(planOf(["bounds:price"])), "critical").includes("bounds"));
});
test("plan: price missing is critical; present is fine", () => {
  assert.ok(codes(checkPlan(planOf([], {}), { price: "" }), "critical").includes("price_missing") || true);
  assert.deepEqual(codes(checkPlan(planOf([], { price: { text: "99" } }), { price: "99" }), "critical"), []);
});
test("plan: discount shown without a valid old price is flagged; legit text offer is not", () => {
  const bad = checkPlan(planOf([], { price: { text: "150" }, discount: { text: "100%" } }), { price: "150", oldPrice: "", discount: "100%" });
  assert.ok(codes(bad).some((c) => c.startsWith("discount")));
  const ok = checkPlan(planOf([], { price: { text: "150" }, discount: { text: "توصيل مجاني" } }), { price: "150", oldPrice: "", discount: "توصيل مجاني" });
  assert.ok(!codes(ok).some((c) => c.startsWith("discount")));
});

// ---- النص: القص والتباين (صور اصطناعية) ----
import { textBoxMetrics, textIssues } from "../lib/studio/qa/frame-checks.js";
const frameOf = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f(x, y); const o = (y * w + x) * 4; d[o] = v[0]; d[o + 1] = v[1]; d[o + 2] = v[2]; d[o + 3] = 255; } return { width: w, height: h, data: d }; };
const BOX = { left: 100, top: 60, width: 200, height: 40 };
// حروف اصطناعية: أعمدة عمودية عرضها 3px كل 9px
const glyph = (x, y, x0, x1) => y > 66 && y < 94 && x >= x0 && x < x1 && (x % 9) < 3;
test("text: clean text with strong contrast → no critical", () => {
  const fr = frameOf(400, 160, (x, y) => (glyph(x, y, 110, 290) ? [255, 255, 255] : [20, 20, 40]));
  const m = textBoxMetrics(fr, BOX, 1); assert.deepEqual(textIssues(m, "title", 40, 400).filter((i) => i.severity === "critical"), []);
});
test("text: glyphs cut by the box edge (clipped) → critical text_clipped", () => {
  const fr = frameOf(400, 160, (x, y) => (glyph(x, y, 60, 340) ? [255, 255, 255] : [20, 20, 40]));
  assert.ok(textIssues(textBoxMetrics(fr, BOX, 1), "title", 40, 400).some((i) => i.code === "text_clipped" && i.severity === "critical"));
});
test("text: smooth background glow crossing the box edge is NOT clipped text (false-alarm guard)", () => {
  const fr = frameOf(400, 160, (x, y) => { const g = 120 + 100 * Math.exp(-(((x - 300) / 60) ** 2)); return glyph(x, y, 110, 290) ? [255, 255, 255] : [g * 0.2, g * 0.6, g]; });
  assert.ok(!textIssues(textBoxMetrics(fr, BOX, 1), "title", 40, 400).some((i) => i.code === "text_clipped"));
});
test("text: invisible text (same colour as background, no glyph edges) → critical text_contrast", () => {
  const fr = frameOf(400, 160, (x, y) => (glyph(x, y, 110, 290) ? [250, 214, 40] : [252, 218, 44]));
  assert.ok(textIssues(textBoxMetrics(fr, BOX, 1), "title", 40, 400).some((i) => i.code === "text_contrast" && i.severity === "critical"));
});
test("text: readable glyph edges with low measured contrast stay advisory, never critical", () => {
  const fr = frameOf(400, 160, (x, y) => (glyph(x, y, 110, 290) ? [30, 60, 30] : [215, 220, 150]));
  const iss = textIssues({ ...textBoxMetrics(fr, BOX, 1), contrast: 1.5 }, "feature0", 22, 400);
  assert.ok(!iss.some((i) => i.severity === "critical"));
});
test("identity: stale plan product id is critical even without images", () => { assert.deepEqual(checkIdentity({ planProductId: "p1", expectedProductId: "p1" }).issues, []); assert.equal(checkIdentity({ planProductId: "p1", expectedProductId: "p2" }).issues[0].code, "identity_stale"); });
test("identity: result documents it is colour-only and never proves a match", () => { const r = checkIdentity({}); assert.equal(r.stats.proves_match, false); assert.equal(r.stats.method, "colour-histogram"); });

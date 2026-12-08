import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { computeDiscount } from "../lib/studio/scene/discount.js";
import { SCENES, SCENE_IDS, rankScenes, SCENE_FAMILIES } from "../lib/studio/scene/scenes.js";
import { validateExport, parseMp4 } from "../lib/studio/scene/mp4check.js";

/* ---- الخصم من السعرين ---- */
test("discount: computed from both prices", () => { const d = computeDiscount("199", "149"); assert.equal(d.pct, 25); assert.equal(d.discount, "25%"); });
test("discount: typed wrong percent is replaced", () => { const d = computeDiscount("200", "150", "-50%"); assert.equal(d.discount, "25%"); assert.equal(d.note, "typed_discount_replaced"); });
test("discount: non-percent offers kept (free delivery / 1+1)", () => { assert.equal(computeDiscount("200", "150", "توصيل مجاني").discount, "توصيل مجاني"); assert.equal(computeDiscount("200", "150", "1+1").discount, "1+1"); });
test("discount: old price not higher → no strike, no percent", () => { const d = computeDiscount("100", "120", "30%"); assert.equal(d.oldPrice, ""); assert.equal(d.discount, ""); });
test("discount: Arabic digits and currency text", () => { assert.equal(computeDiscount("٢٠٠ د.إ", "١٥٠").pct, 25); });
test("discount: single price → typed text untouched", () => { assert.equal(computeDiscount("", "150", "20% OFF").discount, "20% OFF"); });
test("discount: <1% hides old price", () => { assert.equal(computeDiscount("1000", "999.9").oldPrice, ""); });

/* ---- مكتبة المشاهد ---- */
test("scenes: 8 distinct scenes covering the 7 families", () => {
  assert.equal(SCENE_IDS.length, 8);
  assert.deepEqual([...new Set(SCENE_IDS.map((i) => SCENES[i].family))].sort(), [...SCENE_FAMILIES].sort());
  const sig = SCENE_IDS.map((i) => [SCENES[i].kind, SCENES[i].material, SCENES[i].wall, SCENES[i].gobo, SCENES[i].pedMat, SCENES[i].ped].join("|"));
  assert.equal(new Set(sig).size, 8, "scenes differ in composition/material/lighting, not only colour");
});
test("scenes: auto choice by product group", () => {
  assert.equal(rankScenes({ group: "fragrance" })[0], "luxe-noir");
  assert.equal(rankScenes({ group: "electronics" })[0], "tech-neon");
  assert.equal(rankScenes({ group: "food" })[0], "fresh-citrus");
  assert.equal(rankScenes({ group: "general", name: "باقة ورد" })[0], "natural-garden");
  assert.equal(rankScenes({ group: "general", hasDiscount: true })[0], "commercial-burst");
});
test("scenes: manual choice wins; invalid falls back to auto", () => {
  assert.equal(rankScenes({ group: "fragrance", requested: "tech-neon" })[0], "tech-neon");
  assert.equal(rankScenes({ group: "fragrance", requested: "nope" })[0], "luxe-noir");
});
test("scenes: dark product avoids dark non-lowkey scenes", () => {
  const r = rankScenes({ group: "general", analysis: { dark: true } });
  assert.ok(r.indexOf("commercial-burst") > r.indexOf("minimal-pastel"));
});

/* ---- فحص MP4 (يستعمل ffmpeg لتوليد ملفات اختبار إن توفر) ---- */
const hasFF = spawnSync("ffmpeg", ["-version"]).status === 0;
function mk(args) { const dir = mkdtempSync(path.join(tmpdir(), "zq-")); const f = path.join(dir, "t.mp4"); const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...args, f]); assert.equal(r.status, 0, String(r.stderr)); return readFileSync(f); }
const vid = (w, h, d) => ["-f", "lavfi", "-i", `testsrc=size=${w}x${h}:rate=30:duration=${d}`];
const aud = (d) => ["-f", "lavfi", "-i", `sine=frequency=440:duration=${d}`];
test("mp4check: valid 1080 with audio passes", { skip: !hasFF }, () => {
  const b = mk([...vid(1080, 1080, 2), ...aud(2), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest"]);
  const r = validateExport(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), { width: 1080, height: 1080, seconds: 2, wantAudio: true });
  assert.deepEqual(r.issues, []); assert.equal(r.info.video.w, 1080); assert.ok(r.info.audio);
});
test("mp4check: wrong size is rejected (no silent downscale)", { skip: !hasFF }, () => {
  const b = mk([...vid(720, 720, 2), ...aud(2), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest"]);
  const r = validateExport(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), { width: 1080, height: 1080, seconds: 2, wantAudio: true });
  assert.ok(r.issues.some((i) => i.startsWith("size_mismatch")));
});
test("mp4check: missing audio track is rejected when audio expected", { skip: !hasFF }, () => {
  const b = mk([...vid(1080, 1080, 2), "-c:v", "libx264", "-pix_fmt", "yuv420p"]);
  const r = validateExport(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), { width: 1080, height: 1080, seconds: 2, wantAudio: true });
  assert.ok(r.issues.includes("no_audio_track"));
});
test("mp4check: audio/video desync is rejected", { skip: !hasFF }, () => {
  const b = mk([...vid(1080, 1080, 4), ...aud(1.5), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
  const r = validateExport(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), { width: 1080, height: 1080, seconds: 4, wantAudio: true });
  assert.ok(r.issues.some((i) => i.startsWith("av_desync")));
});
test("mp4check: unexpected audio when silent export is rejected; garbage is unparseable-safe", { skip: !hasFF }, () => {
  const b = mk([...vid(1080, 1080, 2), ...aud(2), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest"]);
  assert.ok(validateExport(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), { width: 1080, height: 1080, seconds: 2, wantAudio: false }).issues.includes("unexpected_audio_track"));
  assert.equal(validateExport(new Uint8Array(64).buffer, { width: 1080, height: 1080, seconds: 2, wantAudio: false }).ok, false);
});

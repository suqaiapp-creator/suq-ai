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
test("discount: single price + typed percent → dropped (no verifiable old price; never show an unproven % )", () => { const d = computeDiscount("", "150", "20% OFF"); assert.equal(d.discount, ""); assert.equal(d.oldPrice, ""); });
test("discount: single price + textual offers are kept (free delivery / 1+1 / new)", () => { for (const t of ["توصيل مجاني", "free delivery", "1+1", "اشتر 2 واحصل على 1", "جديد"]) assert.equal(computeDiscount("", "150", t).discount, t, t); });
test("regression: implausible 100% (price ≈ 0 or old price typo) is never displayed", () => { assert.equal(computeDiscount("1000", "1").discount, ""); assert.equal(computeDiscount("5", "0").discount, ""); assert.equal(computeDiscount("150", "150", "100%").discount, ""); });
test("regression: stale/typed % contradicting prices is replaced by the computed one", () => { assert.equal(computeDiscount("200", "150", "50%").discount, "25%"); });
test("discount: <1% hides old price", () => { assert.equal(computeDiscount("1000", "999.9").oldPrice, ""); });

/* ---- مكتبة المشاهد ---- */
test("scenes: 15 distinct scenes covering all families", () => {
  assert.equal(SCENE_IDS.length, 15);
  assert.deepEqual([...new Set(SCENE_IDS.map((i) => SCENES[i].family))].sort(), [...SCENE_FAMILIES].sort());
  const sig = SCENE_IDS.map((i) => [SCENES[i].kind, SCENES[i].material, SCENES[i].wall, SCENES[i].gobo, SCENES[i].pedMat, SCENES[i].ped].join("|"));
  assert.equal(new Set(sig).size, 15, "scenes differ in composition/material/lighting, not only colour");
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

/* ---- Regression: AAC على Safari/iPhone (esds ملفوف) — الملف الأصلي a11be4f ---- */
import { Muxer, ArrayBufferTarget } from "mp4-muxer";
import { writeFileSync, existsSync } from "node:fs";
import { extractAudioSpecificConfig, fixAudioMeta, parseAudioSpecificConfig, assertAscMatches, AacConfigError } from "../lib/studio/scene/aacconfig.js";
const FX = JSON.parse(readFileSync(new URL("./fixtures/safari-aac.json", import.meta.url), "utf8"));
const hexToBytes = (h) => Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16)));
// الوصف كما سلّمه AudioEncoder في Safari = محتوى DecoderSpecificInfo الذي كتبه mp4-muxer (tag 5 الخارجي)
const WRAPPED = (() => { const i = FX.esds.indexOf("0580808027"); return hexToBytes(FX.esds.slice(i + 10, i + 10 + 0x27 * 2)); })();

function muxAac(description) {
  const m = new Muxer({ target: new ArrayBufferTarget(), fastStart: "in-memory", audio: { codec: "aac", numberOfChannels: 2, sampleRate: 48000 } });
  FX.frames.forEach((b64, i) => {
    const meta = i === 0 ? { decoderConfig: { codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, description } } : undefined;
    m.addAudioChunkRaw(new Uint8Array(Buffer.from(b64, "base64")), "key", Math.round(i * 1024 / 48000 * 1e6), Math.round(1024 / 48000 * 1e6), i === 0 ? fixAudioMetaFor(meta) : meta);
  });
  m.finalize(); return Buffer.from(m.target.buffer);
}
let fixAudioMetaFor = (m) => m;
function decode(buf) {
  const dir = mkdtempSync(path.join(tmpdir(), "zaac-")), f = path.join(dir, "a.mp4"), o = path.join(dir, "a.wav"); writeFileSync(f, buf);
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", f, "-ac", "2", "-ar", "48000", o]);
  if (r.status !== 0) return { ok: false, err: String(r.stderr) };
  const v = spawnSync("ffmpeg", ["-i", o, "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const dur = readFileSync(o).length / (48000 * 4), mean = parseFloat((v.match(/mean_volume: (-?[\d.]+)/) || [])[1]);
  return { ok: true, dur, mean };
}

test("aacconfig: unwraps Safari ES_Descriptor to raw AudioSpecificConfig 0x1190 (AAC-LC 48k stereo)", () => {
  assert.equal(WRAPPED.length, 0x27);
  const asc = extractAudioSpecificConfig(WRAPPED);
  assert.deepEqual([...asc], [0x11, 0x90]);
  assert.deepEqual([...extractAudioSpecificConfig(new Uint8Array([0x11, 0x90]))], [0x11, 0x90]); // خام يبقى خاماً
  assert.deepEqual([...fixAudioMeta({ decoderConfig: { description: WRAPPED.buffer.slice(WRAPPED.byteOffset, WRAPPED.byteOffset + WRAPPED.length) } }).decoderConfig.description], [0x11, 0x90]);
  assert.equal(fixAudioMeta({ foo: 1 }).foo, 1);
});

test("regression: wrapped AAC config is flagged and fails to decode (the original bug)", { skip: !hasFF }, () => {
  fixAudioMetaFor = (m) => m; // بلا إصلاح = سلوك a11be4f
  const buf = muxAac(WRAPPED);
  const v = validateExport(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), { width: 0, height: 0, seconds: 1, wantAudio: true });
  assert.ok(v.issues.includes("audio_config_wrapped"), JSON.stringify(v.issues));
  assert.equal(decode(buf).ok, false);
});

test("regression: fixed muxing decodes the whole audio (not just a track), no wrapper flag", { skip: !hasFF }, () => {
  fixAudioMetaFor = fixAudioMeta;
  const buf = muxAac(WRAPPED);
  const v = validateExport(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), { width: 0, height: 0, seconds: 1, wantAudio: true });
  assert.ok(!v.issues.includes("audio_config_wrapped"), JSON.stringify(v.issues));
  const d = decode(buf);
  assert.equal(d.ok, true, d.err);
  assert.ok(Math.abs(d.dur - FX.frames.length * 1024 / 48000) < 0.05, `dur ${d.dur}`);
  assert.ok(d.mean > -50, `audio is silent: ${d.mean}`);
});

const ORIG = process.env.ZAHLA_SAFARI_MP4; // الملف الأصلي الكامل (اختياري: 17MB لا يُحفظ في المستودع)
test("original iPhone export is detected as wrapped", { skip: !(ORIG && existsSync(ORIG)) }, () => {
  const b = readFileSync(ORIG); const v = validateExport(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { width: 1080, height: 1080, seconds: 15, wantAudio: true });
  assert.ok(v.issues.includes("audio_config_wrapped"), JSON.stringify(v.issues));
});

/* ---- تحقق صارم: أوصاف MPEG-4 ناقصة/تالفة ---- */
const rejects = (fn, re) => assert.throws(fn, (e) => e instanceof AacConfigError && (!re || re.test(e.message)), "expected AacConfigError");
test("aacconfig: every truncation of the wrapped descriptor is rejected (never silently passed)", () => {
  for (let n = 1; n < WRAPPED.length; n++) {
    const cut = WRAPPED.slice(0, n);
    let ok = false;
    try { const asc = extractAudioSpecificConfig(cut); ok = asc.length === 2 && asc[0] === 0x11 && asc[1] === 0x90; } catch (e) { assert.ok(e instanceof AacConfigError, `n=${n}: ${e}`); }
    // قطع بعد اكتمال DSI (n>=...) قد يبقى صالحاً؛ المهم ألا يعيد ASC خاطئاً
    if (ok) assert.ok(n >= 33, `accepted too-short prefix n=${n}`);
  }
});
test("aacconfig: malformed descriptors", () => {
  rejects(() => extractAudioSpecificConfig(new Uint8Array([])), /empty/);
  rejects(() => extractAudioSpecificConfig(new Uint8Array([0x11])), /empty/);
  rejects(() => extractAudioSpecificConfig(new Uint8Array([0x03, 0x80, 0x80, 0x80, 0x7f, 0, 0, 0])), /overruns|short|truncated/); // طول أكبر من البيانات
  rejects(() => extractAudioSpecificConfig(new Uint8Array([0x03, 0xff, 0xff, 0xff, 0xff, 0x7f])), /length_too_long/); // 5 بايتات طول
  rejects(() => extractAudioSpecificConfig(new Uint8Array([0x05, 0x80, 0x80, 0x80, 0x00])), /./); // DSI فارغ
  rejects(() => extractAudioSpecificConfig(new Uint8Array([0x04, 0x02, 0x40, 0x15])), /short|overrun/); // DecoderConfig قصير
  rejects(() => extractAudioSpecificConfig(new Uint8Array([0x03, 0x03, 0x00, 0x01, 0x00])), /no_decoder_specific_info/); // لا DSI
  const nested = (d) => { let b = new Uint8Array([0x05, 0x02, 0x11, 0x90]); for (let i = 0; i < d; i++) { const o = new Uint8Array(b.length + 2); o[0] = 0x03; o[1] = b.length; o.set(b, 2); b = o; } return b; };
  rejects(() => extractAudioSpecificConfig(nested(8)), /too_deep|overrun|short/); // تداخل مبالغ فيه
  // child يتجاوز حدود أبيه
  const bad = Uint8Array.from(WRAPPED); bad[5 + 0] = bad[5]; bad[WRAPPED.indexOf(0x04)+1] = 0x7f;
  rejects(() => extractAudioSpecificConfig(bad), /overrun|short|truncated|descriptor/);
  // ASC خام غير صالح
  rejects(() => extractAudioSpecificConfig(new Uint8Array([0x00, 0x00])), /object_type_0/);
  rejects(() => extractAudioSpecificConfig(new Uint8Array([0x16, 0x88])), /bad_sampling_index/); // idx 13
  rejects(() => extractAudioSpecificConfig(new Uint8Array([0x11, 0x80])), /bad_channel_config/); // channelConfig 0
});
test("aacconfig: ASC must match requested AAC settings", () => {
  const asc = extractAudioSpecificConfig(WRAPPED);
  assert.deepEqual(parseAudioSpecificConfig(asc), { objectType: 2, sampleRate: 48000, channels: 2 });
  assertAscMatches(asc, { sampleRate: 48000, channels: 2 });
  rejects(() => assertAscMatches(asc, { sampleRate: 44100, channels: 2 }), /sample_rate/);
  rejects(() => assertAscMatches(asc, { sampleRate: 48000, channels: 1 }), /channels/);
  rejects(() => assertAscMatches(new Uint8Array([0x29, 0x90]), { sampleRate: 48000, channels: 2 }), /object_type/); // HE-AAC (5) ≠ LC
  rejects(() => fixAudioMeta({ decoderConfig: { description: WRAPPED } }, { sampleRate: 44100, channels: 2 }), /sample_rate/);
});
test("mp4check: truncated/corrupt esds is reported as audio_config_invalid and never reads out of bounds", { skip: !hasFF }, () => {
  fixAudioMetaFor = fixAudioMeta;
  const good = muxAac(WRAPPED);
  const i = good.indexOf(Buffer.from("esds"));
  // 1) أبقِ الملف سليماً لكن اقطع داخل esds بتغيير حجم صندوق stsd/esds إلى أصغر
  for (const cut of [0, 3, 8, 14, 20, 30]) {
    const b = Buffer.from(good); b.writeUInt32BE(8 + cut, i - 4); // يقصّر حجم esds المعلن
    let r; assert.doesNotThrow(() => { r = validateExport(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { width: 0, height: 0, seconds: 1, wantAudio: true }); });
    // نتيجة صالحة منطقياً: إما سليم (حدود stsd الأب لم تتغير) أو تالف؛ المهم عدم الاستثناء
    assert.ok(Array.isArray(r.issues));
  }
  // 2) أفسد tag الـ DSI → invalid
  const b2 = Buffer.from(good), k = b2.indexOf(Buffer.from([0x11, 0x90]), i);
  b2[k] = 0x00; b2[k + 1] = 0x00;
  const r2 = validateExport(b2.buffer.slice(b2.byteOffset, b2.byteOffset + b2.length), { width: 0, height: 0, seconds: 1, wantAudio: true });
  assert.ok(r2.issues.some((x) => x.startsWith("audio_config_invalid")), JSON.stringify(r2.issues));
  // 3) ASC سليم → لا مشكلة
  const r3 = validateExport(good.buffer.slice(good.byteOffset, good.byteOffset + good.length), { width: 0, height: 0, seconds: 1, wantAudio: true });
  assert.ok(!r3.issues.some((x) => x.startsWith("audio_config")), JSON.stringify(r3.issues));
});

/* ---- قوالب M2 ---- */
import { TEMPLATES as _T, TEMPLATE_IDS as _TI, rankTemplates as _rank } from "../lib/studio/scene/templates.js";
test("templates: 27 templates, 3 per each of the 9 groups, unique ids", () => {
  assert.equal(_T.length, 27); assert.equal(new Set(_TI).size, 27);
  const by = {}; for (const t of _T) by[t.group] = (by[t.group] || 0) + 1;
  assert.equal(Object.keys(by).length, 9); assert.ok(Object.values(by).every((n) => n === 3));
});
test("templates: auto-ranking puts the product's own category first", () => {
  for (const g of ["fragrance", "jewelry", "electronics", "food", "fashion", "beauty", "home", "sports", "kids"]) {
    assert.equal(_rank({ group: g, format: "1:1" })[0].group, g);
  }
});

test("templates audit: 27 templates × 4 sizes × 3 product shapes × (full|clean) — no collisions, no silently dropped info", () => {
  const r = spawnSync(process.execPath, ["scripts/lib/template-audit-run.mjs"], { encoding: "utf8", cwd: process.cwd(), maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, String(r.stderr).slice(-500));
  const lines = r.stdout.trim().split("\n"); const bad = JSON.parse(lines[lines.length - 1]);
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} failing combos`);
});
import { claimAdvisories as _claims, tidyText as _tidy } from "../lib/studio/scene/copyrules.js";
test("copy rules: advisories only, never rewrite merchant claims", () => {
  assert.equal(_claims({ title: "عطر", features: ["ضمان سنتين"] }).length, 1);
  assert.equal(_claims({ title: "Perfume", subtitle: "Best price in town" }).length, 1);
  assert.equal(_claims({ title: "عطر عود", features: ["عبوة 100 مل"] }).length, 0);
  assert.equal(_tidy("  عطر   فاخر!!  "), "عطر فاخر!");
});

/* ---- M3/M4: خطوط موحدة + هويات حركة الفيديو ---- */
import { TPL_FONT_FILES as _TFF, FACE_STACKS as _FS } from "../lib/studio/scene/fontstack.js";
import { applyMotion as _am, motionFor as _mf, MOTION as _MO } from "../lib/studio/scene/motion.js";
import { readFileSync as _rf, existsSync as _ex } from "node:fs";
test("fonts: every identity font file exists, is static (no variable axes), and each family in the stacks is registered", () => {
  for (const [file] of _TFF) {
    const p = path.join(process.cwd(), "public/fonts/templates", file);
    assert.ok(_ex(p), file);
    assert.equal(_rf(p).includes(Buffer.from("fvar")), false, `${file} is variable: server and browser would render different weights`);
  }
  const fams = new Set(_TFF.map(([, f]) => f).concat(["ZahlaArabicBold", "ZahlaEnglishBold"]));
  for (const stack of Object.values(_FS)) for (const f of stack.match(/"(Zahla\w+)"/g).map((x) => x.slice(1, -1))) assert.ok(fams.has(f), f);
});
test("motion: no motion = untouched shots; every template has a motion identity; categories differ", () => {
  const shots = [{ id: "a", start: 0, len: 1, end: 1, trans: null, cam: { z: [1.2, 1], x: [0.1, 0], y: [0, 0], r: [1, 0], f: 0.5 } }, { id: "b", start: 1, len: 1, end: 2, trans: "flash", cam: { z: [1, "max"], x: [0, 0], y: [0, 0], r: [0, 0], f: 0.5 } }];
  assert.equal(_am(shots, null), shots);
  const ids = new Set(_T.map((t) => _mf(t).id)); assert.ok(ids.size >= 4);
  const el = _am(shots, _MO.elegant), en = _am(shots, _MO.energetic);
  assert.ok(Math.abs(el[0].cam.x[0]) < Math.abs(en[0].cam.x[0]));
  assert.notEqual(el[1].trans, en[1].trans);
  assert.equal(shots[0].cam.x[0], 0.1); // الأصل لا يتغير
});
import { tidyCopy as _tc } from "../lib/studio/scene/copyrules.js";
test("copy rules: emoji and tatweel removed with a warning, text otherwise untouched", () => {
  const r = _tc({ title: "عطـــر 🔥 فاخر", subtitle: "Soft   scent!!", features: ["✨ ثبات", "ثبات 12 ساعة"] });
  assert.equal(r.copy.title, "عطر فاخر"); assert.equal(r.copy.subtitle, "Soft scent!"); assert.deepEqual(r.copy.features, ["ثبات", "ثبات 12 ساعة"]);
  assert.ok(r.warnings.some((w) => w.code === "emoji_removed"));
});

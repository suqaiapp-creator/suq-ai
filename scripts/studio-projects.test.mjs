import test from "node:test"; import assert from "node:assert/strict";
import { listProjects, initSave, finalizeSave, removeProject } from "../lib/studio/projects/service.js";
import { LIMITS, sanitizeProject, sniff, videoLimit, BUCKET } from "../lib/studio/projects/model.js";
// قاعدة وهمية: shops/products/ad_videos + تخزين خاص (ملف = {size, head, at})
const OLD = Date.now() - 2 * 3600_000;
function fake(init = {}) {
  const db = { shops: [{ id: "s1", owner_id: "u1" }, { id: "s2", owner_id: "u2" }], products: [{ id: "11111111-1111-4111-8111-111111111111", shop_id: "s1" }, { id: "22222222-2222-4222-8222-222222222222", shop_id: "s2" }], ad_videos: init.ad_videos || [] }, files = new Map(), removed = []; let tick = 0;
  const q = (t) => { let f = []; const apply = () => db[t].filter((r) => f.every(([c, v]) => r[c] === v)); const o = { select: () => o, eq: (c, v) => { f.push([c, v]); return o; }, order: () => o, maybeSingle: async () => ({ data: apply()[0] || null }), single: async () => ({ data: apply()[0] || null }),
    then: (res) => res({ data: apply(), error: null }), insert: (r) => { const row = { id: crypto.randomUUID(), created_at: new Date(Date.now() + ++tick).toISOString(), ...r }; db[t].push(row); return { select: () => ({ single: async () => ({ data: row, error: init.insertFail ? { message: "x" } : null }) }) }; },
    delete: () => { const d = { eq: (c, v) => { f.push([c, v]); return d; }, then: (res) => { const del = apply(); db[t] = db[t].filter((r) => !del.includes(r)); res({ error: init.deleteFail ? { message: "x" } : null }); } }; return d; } }; return o; };
  const storage = { from: (b) => { assert.equal(b, BUCKET); return { createSignedUploadUrl: async (p) => ({ data: { token: "tok:" + p }, error: null }), remove: async (ps) => { removed.push(...ps); ps.forEach((p) => files.delete(p)); return {}; },
    createSignedUrl: async (p) => ({ data: { signedUrl: "https://s/" + p } }), createSignedUrls: async (ps) => ({ data: ps.map((path) => ({ path, signedUrl: "https://s/" + path + "?token=t" })) }),
    list: async (dir, o = {}) => { const names = new Map(); for (const [p, f] of files) { if (!p.startsWith(dir + "/")) continue; const rest = p.slice(dir.length + 1); if (rest.includes("/")) names.set(rest.split("/")[0], { name: rest.split("/")[0] }); else if (!o.search || rest === o.search) names.set(rest, { name: rest, metadata: { size: f.size }, created_at: new Date(f.at).toISOString(), updated_at: new Date(f.upd || f.at).toISOString() }); } return { data: [...names.values()] }; } }; } };
  return { db, files, removed, from: q, storage };
}
const MP4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0]), JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0]), PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0]);
const P = { product: { id: "11111111-1111-4111-8111-111111111111", image_url: "https://x/y.jpg" }, title: "عطر", lang: "ar", format: "9:16", dur: 10, optIdx: 1, features: ["أ", "ب"], price: "450", music: true, W: 1080, H: 1920, seconds: 10 };
const sha = (c) => c.repeat(64), SRC = sha("5");
const heads = (a) => (p) => a.files.get(p)?.head || null;
async function save(a, user, p = P, s = sha("a"), sizes = { v: 6e6, t: 5e4, s: 4e5 }, extra = {}, heads_ = {}) {
  const body = { video_bytes: sizes.v, thumb_bytes: sizes.t, src_bytes: sizes.s, sha256: s, src_sha256: extra.src_sha256 || SRC, ...extra };
  const i = await initSave(a, user, { project: p, ...body }); if (!i.ok || i.duplicate) return i;
  a.files.set(i.upload.video.path, { size: sizes.v, head: heads_.video || MP4, at: Date.now() }); a.files.set(i.upload.thumb.path, { size: sizes.t, head: heads_.thumb || JPG, at: Date.now() });
  if (i.upload.src) a.files.set(i.upload.src.path, { size: sizes.s, head: heads_.src || PNG, at: Date.now() });
  return finalizeSave(a, user, { id: i.id, project: p, sha256: s, src_sha256: body.src_sha256, replace_id: extra.replace_id }, { head: heads(a) });
}
test("save → list (signed urls) → reopen data + product snapshot intact", async () => {
  const a = fake(); const r = await save(a, "u1"); assert.ok(r.ok); const l = await listProjects(a, "u1"), it = l.items[0];
  assert.equal(it.project.format, "9:16"); assert.deepEqual(it.project.features, ["أ", "ب"]); assert.equal(it.project.bytes.video, 6e6);
  assert.match(it.video_url, /token=/); assert.match(it.src_url, /\/src\/.*\.png/); assert.equal(l.usage.bytes, 6e6 + 5e4 + 4e5); assert.ok(a.db.ad_videos[0].video_url.startsWith("private://"));
});
test("same product snapshot shared across projects: stored once, counted once, removed with the last", async () => {
  const a = fake(); const r1 = await save(a, "u1"); const r2 = await save(a, "u1", { ...P, title: "ب" }, sha("b")); assert.ok(r2.ok);
  assert.equal([...a.files.keys()].filter((p) => p.includes("/src/")).length, 1); assert.equal((await listProjects(a, "u1")).usage.bytes, 2 * (6e6 + 5e4) + 4e5);
  await removeProject(a, "u1", r1.id); assert.equal([...a.files.keys()].filter((p) => p.includes("/src/")).length, 1);
  await removeProject(a, "u1", r2.id); assert.equal(a.files.size, 0);
});
test("other merchant cannot see/delete; cannot attach foreign product; paths inside own folder", async () => {
  const a = fake(); const r = await save(a, "u1"); assert.equal((await listProjects(a, "u2")).items.length, 0); assert.equal((await removeProject(a, "u2", r.id)).status, 404); assert.equal(a.db.ad_videos.length, 1);
  assert.equal((await initSave(a, "u1", { project: { ...P, product: { id: "22222222-2222-4222-8222-222222222222" } }, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 1e5, sha256: sha("b"), src_sha256: SRC })).code, "product_not_yours");
  const j = await initSave(a, "u2", { project: { ...P, product: { id: null } }, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 1e5, sha256: sha("c"), src_sha256: SRC }); assert.ok(Object.values(j.upload).every((u) => u.path.startsWith("studio/s2/"))); // نفس بصمة اللقطة عند تاجر آخر لا تُشارَك
});
test("duplicate content is not stored twice", async () => { const a = fake(); await save(a, "u1"); const r = await initSave(a, "u1", { project: P, video_bytes: 6e6, thumb_bytes: 5e4, src_bytes: 4e5, sha256: sha("a"), src_sha256: SRC }); assert.equal(r.duplicate, true); });
test("safe replace: old files/row survive a failed finalize; removed only after success", async () => {
  const a = fake(); const r = await save(a, "u1"); const oldFiles = [...a.files.keys()];
  a.db.__ = 0; const bad = await save(a, "u1", { ...P, title: "x" }, sha("9"), undefined, { replace_id: r.id }, { video: new Uint8Array(16) }); assert.equal(bad.code, "invalid_file_type");
  assert.equal(a.db.ad_videos.length, 1); assert.ok(oldFiles.every((p) => a.files.has(p))); // القديم سالم
  const ok = await save(a, "u1", { ...P, title: "تعديل" }, sha("9"), { v: 7e6, t: 5e4, s: 4e5 }, { replace_id: r.id }); assert.ok(ok.ok); assert.equal(a.db.ad_videos.length, 1); assert.equal((await listProjects(a, "u1")).items[0].project.title, "تعديل");
  assert.equal(a.files.size, 3); assert.ok(!a.files.has(oldFiles.find((p) => p.endsWith(".mp4")))); // لا ملفات يتيمة
});
test("insert failure keeps old project and cleans new files; failed delete of old row reports warn", async () => {
  const a = fake({ insertFail: true }); const r = await save(a, "u1"); assert.equal(r.code, "save_failed"); assert.equal([...a.files.keys()].filter((p) => !p.includes("/src/")).length, 0);
  const b = fake(); const r1 = await save(b, "u1"); b.deleteFail = true; const bb = fake({ deleteFail: true, ad_videos: b.db.ad_videos }); b.files.forEach((v, k) => bb.files.set(k, v)); const r2 = await save(bb, "u1", P, sha("8"), undefined, { replace_id: r1.id }); assert.ok(r2.ok); assert.equal(r2.warn, "old_not_removed");
});
test("orphans (interrupted uploads) are swept after 1h, fresh ones and referenced ones kept", async () => {
  const a = fake(); const r = await save(a, "u1"); a.files.set("studio/s1/dead.mp4", { size: 5, at: OLD }); a.files.set("studio/s1/fresh.mp4", { size: 5, at: Date.now() }); a.files.set("studio/s1/src/" + sha("7") + ".png", { size: 5, at: OLD });
  await listProjects(a, "u1"); assert.ok(!a.files.has("studio/s1/dead.mp4")); assert.ok(a.files.has("studio/s1/fresh.mp4")); assert.ok(![...a.files.keys()].some((p) => p.includes(sha("7")))); assert.equal(a.db.ad_videos.length, 1); assert.ok(r.ok);
});
test("concurrent saves cannot exceed the project quota (earlier wins, later rolls back)", async () => {
  const a = fake(); for (let i = 0; i < LIMITS.maxProjects - 1; i++) a.db.ad_videos.push({ id: crypto.randomUUID(), shop_id: "s1", mode: "studio_recipes", created_at: "2020-01-01T00:00:00.000Z", prompt: JSON.stringify({ v: 1, kind: "studio_recipes", sha256: i.toString(16).padStart(64, "0"), bytes: { video: 1e6, thumb: 1e4 }, src: { sha256: sha("e"), bytes: 1e5 } }) });
  a.files.set("studio/s1/src/" + sha("e") + ".png", { size: 1e5, head: PNG, at: Date.now() });
  const mk = async (s) => { const i = await initSave(a, "u1", { project: P, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 1e5, sha256: s, src_sha256: sha("e") }); assert.ok(i.ok); a.files.set(i.upload.video.path, { size: 1e6, head: MP4, at: Date.now() }); a.files.set(i.upload.thumb.path, { size: 1e4, head: JPG, at: Date.now() }); return i; };
  const i1 = await mk(sha("1")), i2 = await mk(sha("2")); // كلاهما اجتاز الفحص المبدئي (29 مشروعاً)
  const f = (i, s) => finalizeSave(a, "u1", { id: i.id, project: P, sha256: s, src_sha256: sha("e") }, { head: heads(a) });
  const [r1, r2] = [await f(i1, sha("1")), await f(i2, sha("2"))]; assert.ok(r1.ok); assert.equal(r2.code, "too_many_projects"); assert.equal(a.db.ad_videos.length, LIMITS.maxProjects); assert.ok(!a.files.has(i2.upload.video.path));
});
test("quota: size, count, total, src", async () => {
  const mkRow = (n, v) => ({ id: crypto.randomUUID(), shop_id: "s1", mode: "studio_recipes", prompt: JSON.stringify({ v: 1, kind: "studio_recipes", sha256: n.toString(16).padStart(64, "0"), bytes: { video: v, thumb: 1e4 } }) });
  const a = fake(); const body = { project: P, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 1e5, sha256: sha("d"), src_sha256: SRC };
  assert.equal((await initSave(a, "u1", { ...body, video_bytes: LIMITS.maxVideoBytes + 1 })).code, "video_too_large"); assert.equal((await initSave(a, "u1", { ...body, src_bytes: LIMITS.maxSrcBytes + 1 })).code, "src_too_large");
  const b = fake({ ad_videos: Array.from({ length: LIMITS.maxProjects }, (_, i) => mkRow(i, 1e6)) }); assert.equal((await initSave(b, "u1", body)).code, "too_many_projects");
  const c = fake({ ad_videos: [0, 1, 2].map((i) => mkRow(i, 200e6)) }); assert.equal((await initSave(c, "u1", { ...body, video_bytes: 39e6 })).code, "storage_full");
});
test("magic bytes + 30s limit", () => { assert.ok(sniff("video", MP4)); assert.ok(!sniff("video", JPG)); assert.ok(sniff("thumb", JPG)); assert.ok(!sniff("thumb", PNG)); assert.ok(sniff("src", PNG)); assert.ok(!sniff("src", MP4)); assert.equal(videoLimit(15), 40 * 1048576); assert.equal(videoLimit(30), 60 * 1048576); });
test("finalize without upload fails", async () => { const a = fake(); const r = await finalizeSave(a, "u1", { id: crypto.randomUUID(), project: P, sha256: sha("2"), src_sha256: SRC }, { head: heads(a) }); assert.equal(r.code, "files_missing"); });
test("sanitize rejects bad format/duration and trims text", () => { assert.equal(sanitizeProject({ format: "3:2", dur: 10 }), null); const s = sanitizeProject({ format: "1:1", dur: 10, title: "x".repeat(200), price: "45a0", features: ["1", "2", "3", "4"] }); assert.equal(s.title.length, 70); assert.equal(s.price, "450"); assert.equal(s.features.length, 3); });
test("no user without shop", async () => { const a = fake(); assert.equal((await listProjects(a, "ghost")).code, "no_shop"); });

test("sweep keeps an old unreferenced snapshot that was just re-uploaded (updated_at fresh) but removes a truly old one", async () => {
  const a = fake(); await save(a, "u1"); a.files.set("studio/s1/src/" + sha("6") + ".png", { size: 5, at: OLD, upd: Date.now() }); a.files.set("studio/s1/src/" + sha("7") + ".png", { size: 5, at: OLD, upd: OLD });
  await listProjects(a, "u1"); assert.ok(a.files.has("studio/s1/src/" + sha("6") + ".png")); assert.ok(!a.files.has("studio/s1/src/" + sha("7") + ".png"));
});
test("shared snapshot deleted between init and finalize → no row is created (files_missing), nothing dangling", async () => {
  const a = fake(); const r1 = await save(a, "u1"); const i = await initSave(a, "u1", { project: P, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 4e5, sha256: sha("b"), src_sha256: SRC }); assert.equal(i.src_reused, true);
  a.files.set(i.upload.video.path, { size: 1e6, head: MP4, at: Date.now() }); a.files.set(i.upload.thumb.path, { size: 1e4, head: JPG, at: Date.now() });
  await removeProject(a, "u1", r1.id); // آخر مرجع للقطة: تُحذف
  const f = await finalizeSave(a, "u1", { id: i.id, project: P, sha256: sha("b"), src_sha256: SRC }, { head: heads(a) }); assert.equal(f.code, "files_missing"); assert.equal(a.db.ad_videos.length, 0); assert.equal(a.files.size, 0);
});
test("race: competing row already counted → this save rolls back, total never exceeds limit", async () => {
  const a = fake(); for (let i = 0; i < LIMITS.maxProjects - 1; i++) a.db.ad_videos.push({ id: crypto.randomUUID(), shop_id: "s1", mode: "studio_recipes", created_at: "2020-01-01T00:00:00.000Z", prompt: JSON.stringify({ v: 1, kind: "studio_recipes", sha256: i.toString(16).padStart(64, "0"), bytes: { video: 1e6, thumb: 1e4 } }) });
  const i1 = await initSave(a, "u1", { project: P, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 1e5, sha256: sha("1"), src_sha256: SRC }); assert.ok(i1.ok);
  a.files.set(i1.upload.video.path, { size: 1e6, head: MP4, at: Date.now() }); a.files.set(i1.upload.thumb.path, { size: 1e4, head: JPG, at: Date.now() }); a.files.set(i1.upload.src.path, { size: 1e5, head: PNG, at: Date.now() });
  a.db.ad_videos.push({ id: crypto.randomUUID(), shop_id: "s1", mode: "studio_recipes", created_at: "2999-01-01T00:00:00.000Z", prompt: JSON.stringify({ v: 1, kind: "studio_recipes", sha256: sha("z"), bytes: { video: 1e6, thumb: 1e4 } }) }); // حفظ منافس أُدرج بعد فحصنا المبدئي
  const r = await finalizeSave(a, "u1", { id: i1.id, project: P, sha256: sha("1"), src_sha256: SRC }, { head: heads(a) }); assert.equal(r.code, "too_many_projects"); assert.equal(a.db.ad_videos.length, LIMITS.maxProjects);
});

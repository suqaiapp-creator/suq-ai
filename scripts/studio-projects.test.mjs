import test from "node:test"; import assert from "node:assert/strict";
import { listProjects, initSave, finalizeSave, removeProject } from "../lib/studio/projects/service.js";
import { LIMITS, sanitizeProject, sniff, videoLimit, BUCKET, parsePrompt, checkQuota, usage } from "../lib/studio/projects/model.js";
// نسخة وهمية: الجداول + تخزين خاص + rpc (محاكاة لدوال SQL التي اختُبرت فعلياً على PostgreSQL 16 بتزامن حقيقي)
const OLD = Date.now() - 2 * 3600_000, OLD8D = Date.now() - 8 * 86400_000, S1 = "aaaaaaaa-0000-4000-8000-000000000001", S2 = "aaaaaaaa-0000-4000-8000-000000000002", PR1 = "11111111-1111-4111-8111-111111111111", PR2 = "22222222-2222-4222-8222-222222222222";
function fake(init = {}) {
  const db = { shops: [{ id: S1, owner_id: "u1" }, { id: S2, owner_id: "u2" }], products: [{ id: PR1, shop_id: S1 }, { id: PR2, shop_id: S2 }], ad_videos: init.ad_videos || [] }, files = new Map(), removed = [], hooks = init.hooks || {}; let tick = 0;
  const q = (t) => { let f = []; const apply = () => db[t].filter((r) => f.every(([c, v]) => r[c] === v)); const o = { select: () => o, eq: (c, v) => { f.push([c, v]); return o; }, order: () => o, maybeSingle: async () => ({ data: apply()[0] || null }), then: (res) => res({ data: apply(), error: null }) }; return o; };
  const fakeRpc = (fn, a) => {
    if (hooks.rpcFail && fn === "zahla_studio_commit") return { data: null, error: { message: "x" } };
    const rowsOfShop = (ex) => db.ad_videos.filter((r) => r.shop_id === a.p_shop && r.mode === "studio_recipes" && r.id !== ex);
    const oldOf = (row) => { const p = parsePrompt(row.prompt), left = rowsOfShop(row.id).some((r) => parsePrompt(r.prompt)?.src?.sha256 === p.src.sha256); return { old_files: [p.files.video, p.files.thumb], old_src: left ? null : p.files.src, old_sha: p.src.sha256 }; };
    if (fn === "zahla_studio_src_refs") return { data: hooks.refs !== undefined ? hooks.refs : rowsOfShop(a.p_exclude).filter((r) => parsePrompt(r.prompt)?.src?.sha256 === a.p_sha).length };
    if (fn === "zahla_studio_commit") {
      if (!db.shops.find((x) => x.id === a.p_shop && x.owner_id === a.p_owner)) return { data: { ok: false, code: "forbidden" } };
      const np = parsePrompt(a.p_row.prompt); const dup = db.ad_videos.find((r) => r.shop_id === a.p_shop && parsePrompt(r.prompt)?.files?.video === np.files.video); if (dup) return { data: { ok: true, id: dup.id, replayed: true, old_files: [] } }; if (!db.products.find((p) => p.id === a.p_row.product_id && p.shop_id === a.p_shop)) return { data: { ok: false, code: "product_not_yours" } };
      const rows = rowsOfShop(a.p_replace), qq = checkQuota(rows, { videoBytes: np.bytes.video, thumbBytes: np.bytes.thumb, srcBytes: np.src.bytes, srcSha: np.src.sha256, seconds: 10 }); if (!qq.ok && ["too_many_projects", "storage_full"].includes(qq.code)) return { data: { ok: false, code: qq.code } };
      const row = { id: crypto.randomUUID(), created_at: new Date(Date.now() + ++tick).toISOString(), shop_id: a.p_shop, mode: "studio_recipes", ...a.p_row }; let old = {}; const rep = a.p_replace && db.ad_videos.find((r) => r.id === a.p_replace && r.shop_id === a.p_shop);
      if (a.p_replace && !rep) return { data: { ok: false, code: "not_found" } }; db.ad_videos.push(row); if (rep) { db.ad_videos = db.ad_videos.filter((r) => r !== rep); old = oldOf(rep); const same = parsePrompt(rep.prompt).src.sha256 === np.src.sha256; if (same) old.old_src = null; }
      return { data: { ok: true, id: row.id, old_files: old.old_files || [], old_src: old.old_src || null, old_sha: old.old_sha || null } };
    }
    if (fn === "zahla_studio_remove") { if (!db.shops.find((x) => x.id === a.p_shop && x.owner_id === a.p_owner)) return { data: { ok: false, code: "forbidden" } }; const row = db.ad_videos.find((r) => r.id === a.p_id && r.shop_id === a.p_shop); if (!row) return { data: { ok: false, code: "not_found" } }; db.ad_videos = db.ad_videos.filter((r) => r !== row); return { data: { ok: true, ...oldOf(row) } }; }
  };
  const storage = { from: (b) => { assert.equal(b, BUCKET); return { createSignedUploadUrl: async (p) => ({ data: { token: "tok:" + p }, error: null }), remove: async (ps) => { removed.push(...ps); ps.forEach((p) => files.delete(p)); return {}; },
    move: async (a, b2) => { if (!files.has(a) || files.has(b2)) return { error: { message: "x" } }; files.set(b2, { ...files.get(a), at: Date.now() }); files.delete(a); return {}; },
    createSignedUrl: async (p) => ({ data: { signedUrl: "https://s/" + p } }), createSignedUrls: async (ps) => ({ data: ps.map((path) => ({ path, signedUrl: files.has(path) ? "https://s/" + path + "?token=t" : null, error: files.has(path) ? null : "Object not found" })) }),
    list: async (dir, o = {}) => { const names = new Map(); for (const [p, f] of files) { if (!p.startsWith(dir + "/")) continue; const rest = p.slice(dir.length + 1); if (rest.includes("/")) names.set(rest.split("/")[0], { name: rest.split("/")[0] }); else if (!o.search || rest.includes(o.search)) names.set(rest, { name: rest, metadata: { size: f.size }, created_at: new Date(f.at).toISOString(), updated_at: new Date(f.upd || f.at).toISOString() }); } return { data: [...names.values()] }; } }; } };
  return { db, files, removed, from: q, storage, rpc: async (fn, a) => fakeRpc(fn, a) };
}
const MP4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0]), JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0]), PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0]);
const P = { product: { id: PR1, image_url: "https://x/y.jpg" }, title: "عطر", lang: "ar", format: "9:16", dur: 10, optIdx: 1, features: ["أ", "ب"], price: "450", music: true, W: 1080, H: 1920, seconds: 10 };
const sha = (c) => c.repeat(64), SRC = sha("5"), srcP = (s, shop = S1) => `studio/${shop}/src/${s}.png`;
const heads = (a) => (p) => a.files.get(p)?.head || null;
async function save(a, user, p = P, s = sha("a"), sizes = { v: 6e6, t: 5e4, s: 4e5 }, extra = {}, heads_ = {}) {
  const body = { video_bytes: sizes.v, thumb_bytes: sizes.t, src_bytes: sizes.s, sha256: s, src_sha256: extra.src_sha256 || SRC, ...extra };
  const i = await initSave(a, user, { project: p, ...body }); if (!i.ok || i.duplicate) return i;
  a.files.set(i.upload.video.path, { size: sizes.v, head: heads_.video || MP4, at: Date.now() }); a.files.set(i.upload.thumb.path, { size: sizes.t, head: heads_.thumb || JPG, at: Date.now() });
  if (i.upload.src) a.files.set(i.upload.src.path, { size: sizes.s, head: heads_.src || PNG, at: Date.now(), upd: Date.now() });
  return finalizeSave(a, user, { id: i.id, project: p, sha256: s, src_sha256: body.src_sha256, replace_id: extra.replace_id }, { head: heads(a) });
}
const srcFiles = (a) => [...a.files.keys()].filter((p) => p.includes("/src/"));
test("save → list (signed urls) → snapshot intact; product required", async () => {
  const a = fake(); const r = await save(a, "u1"); assert.ok(r.ok); const l = await listProjects(a, "u1"), it = l.items[0];
  assert.equal(it.project.format, "9:16"); assert.deepEqual(it.project.features, ["أ", "ب"]); assert.match(it.video_url, /token=/); assert.match(it.src_url, /\/src\/.*\.png/); assert.equal(l.usage.bytes, 6e6 + 5e4 + 4e5); assert.ok(a.db.ad_videos[0].video_url.startsWith("private://"));
  assert.equal((await initSave(a, "u1", { project: { ...P, product: { id: null } }, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 1e5, sha256: sha("b"), src_sha256: SRC })).code, "invalid_project");
});
test("shared snapshot: one file, counted once, last removal goes to trash then is swept", async () => {
  const a = fake(); const r1 = await save(a, "u1"), r2 = await save(a, "u1", { ...P, title: "ب" }, sha("b")); assert.ok(r2.ok); assert.equal(srcFiles(a).length, 1);
  await removeProject(a, "u1", r1.id); assert.equal(srcFiles(a).length, 1); // ما زال مستخدماً
  await removeProject(a, "u1", r2.id); assert.equal(srcFiles(a).length, 0); const trash = [...a.files.keys()].filter((p) => p.includes("/trash/")); assert.equal(trash.length, 1);
  a.files.set(trash[0], { ...a.files.get(trash[0]) }); const t = trash[0].replace(/-\d+\.png$/, `-${OLD8D}.png`); a.files.set(t, a.files.get(trash[0])); a.files.delete(trash[0]); await listProjects(a, "u1"); assert.equal(a.files.size, 0);
});
test("release race: a new project references the snapshot right after removal → snapshot is restored, not lost", async () => {
  const a = fake({ hooks: { refs: 1 } }); const r = await save(a, "u1"); await removeProject(a, "u1", r.id); assert.equal(srcFiles(a).length, 1); assert.equal([...a.files.keys()].filter((p) => p.includes("/trash/")).length, 0);
});
test("snapshot vanished right after commit → project kept, flagged, not rolled back", async () => {
  const a = fake(); const i = await initSave(a, "u1", { project: P, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 4e5, sha256: sha("c"), src_sha256: SRC }); a.files.set(i.upload.video.path, { size: 1e6, head: MP4, at: Date.now() }); a.files.set(i.upload.thumb.path, { size: 1e4, head: JPG, at: Date.now() }); a.files.set(i.upload.src.path, { size: 4e5, head: PNG, at: Date.now() });
  const orig = a.rpc; a.rpc = async (fn, x) => { const r = await orig(fn, x); if (fn === "zahla_studio_commit") a.files.delete(i.upload.src.path); return r; };
  const f = await finalizeSave(a, "u1", { id: i.id, project: P, sha256: sha("c"), src_sha256: SRC }, { head: heads(a) }); assert.ok(f.ok); assert.equal(f.warn, "snapshot_missing"); assert.equal(a.db.ad_videos.length, 1); assert.equal((await listProjects(a, "u1")).items[0].src_missing, true);
});
test("isolation: other merchant, foreign product, own-folder paths, tampered prompt paths never signed", async () => {
  const a = fake(); const r = await save(a, "u1"); assert.equal((await listProjects(a, "u2")).items.length, 0); assert.equal((await removeProject(a, "u2", r.id)).status, 404);
  assert.equal((await initSave(a, "u1", { project: { ...P, product: { id: PR2 } }, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 1e5, sha256: sha("b"), src_sha256: SRC })).code, "product_not_yours");
  const j = await initSave(a, "u2", { project: { ...P, product: { id: PR2 } }, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 1e5, sha256: sha("c"), src_sha256: SRC }); assert.ok(Object.values(j.upload).every((u) => u.path.startsWith("studio/" + S2 + "/")));
  const row = a.db.ad_videos[0], p = JSON.parse(row.prompt); p.files.video = `studio/${S2}/${crypto.randomUUID()}.mp4`; p.files.src = "studio/x/../../etc.png"; row.prompt = JSON.stringify(p);
  const it = (await listProjects(a, "u1")).items[0]; assert.equal(it.video_url, null); assert.equal(it.src_url, null); assert.ok(it.thumbnail_url);
});
test("duplicate content is not stored twice", async () => { const a = fake(); await save(a, "u1"); const r = await initSave(a, "u1", { project: P, video_bytes: 6e6, thumb_bytes: 5e4, src_bytes: 4e5, sha256: sha("a"), src_sha256: SRC }); assert.equal(r.duplicate, true); });
test("safe replace: old survives failed validation; replaced + old files removed only after success", async () => {
  const a = fake(); const r = await save(a, "u1"); const oldFiles = [...a.files.keys()];
  const bad = await save(a, "u1", { ...P, title: "x" }, sha("9"), undefined, { replace_id: r.id }, { video: new Uint8Array(16) }); assert.equal(bad.code, "invalid_file_type"); assert.equal(a.db.ad_videos.length, 1); assert.ok(oldFiles.every((p) => a.files.has(p)));
  const ok = await save(a, "u1", { ...P, title: "تعديل" }, sha("9"), { v: 7e6, t: 5e4, s: 4e5 }, { replace_id: r.id }); assert.ok(ok.ok); assert.equal(a.db.ad_videos.length, 1); assert.equal((await listProjects(a, "u1")).items[0].project.title, "تعديل"); assert.equal(a.files.size, 3);
});
test("db commit failure/quota refusal: old project intact, new files cleaned", async () => {
  const a = fake({ hooks: { rpcFail: true } }); assert.equal((await save(a, "u1")).code, "save_failed"); assert.equal([...a.files.keys()].filter((p) => !p.includes("/src/")).length, 0);
  const b = fake(); for (let i = 0; i < LIMITS.maxProjects; i++) b.db.ad_videos.push({ id: crypto.randomUUID(), shop_id: S1, mode: "studio_recipes", prompt: JSON.stringify({ v: 1, kind: "studio_recipes", sha256: i.toString(16).padStart(64, "0"), bytes: { video: 1e5, thumb: 1e3 }, src: { sha256: sha("e"), bytes: 1e4 } }) });
  const i = await initSave(b, "u1", { project: P, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 1e5, sha256: sha("1"), src_sha256: SRC }); assert.equal(i.code, "too_many_projects"); // الفحص المسبق؛ والتثبيت الذري في SQL (اختُبر بتزامن حقيقي)
});
test("sweep: old orphans removed; fresh, re-uploaded (updated_at) and referenced kept", async () => {
  const a = fake(); await save(a, "u1"); a.files.set(`studio/${S1}/dead.mp4`, { size: 5, at: OLD }); a.files.set(`studio/${S1}/fresh.mp4`, { size: 5, at: Date.now() }); a.files.set(srcP(sha("6")), { size: 5, at: OLD, upd: Date.now() }); a.files.set(srcP(sha("7")), { size: 5, at: OLD, upd: OLD });
  await listProjects(a, "u1"); assert.ok(!a.files.has(`studio/${S1}/dead.mp4`)); assert.ok(a.files.has(`studio/${S1}/fresh.mp4`)); assert.ok(a.files.has(srcP(sha("6")))); assert.ok(!a.files.has(srcP(sha("7")))); assert.equal(a.db.ad_videos.length, 1);
});
test("upload_busy: repeated init without finalize cannot pile up unreferenced files", async () => {
  const a = fake(); a.files.set(`studio/${S1}/a.mp4`, { size: LIMITS.maxPendingBytes + 1, at: Date.now() }); assert.equal((await initSave(a, "u1", { project: P, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 1e5, sha256: sha("b"), src_sha256: SRC })).code, "upload_busy");
});
test("quota pre-check: size, count, total, src", async () => {
  const mkRow = (n, v) => ({ id: crypto.randomUUID(), shop_id: S1, mode: "studio_recipes", prompt: JSON.stringify({ v: 1, kind: "studio_recipes", sha256: n.toString(16).padStart(64, "0"), bytes: { video: v, thumb: 1e4 } }) });
  const a = fake(); const body = { project: P, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 1e5, sha256: sha("d"), src_sha256: SRC };
  assert.equal((await initSave(a, "u1", { ...body, video_bytes: LIMITS.maxVideoBytes + 1 })).code, "video_too_large"); assert.equal((await initSave(a, "u1", { ...body, src_bytes: LIMITS.maxSrcBytes + 1 })).code, "src_too_large");
  const c = fake({ ad_videos: [0, 1, 2].map((i) => mkRow(i, 200e6)) }); assert.equal((await initSave(c, "u1", { ...body, video_bytes: 39e6 })).code, "storage_full");
});
test("magic bytes, 30s limit, sanitize, no shop, missing files", async () => {
  assert.ok(sniff("video", MP4) && !sniff("video", JPG) && sniff("thumb", JPG) && !sniff("thumb", PNG) && sniff("src", PNG) && !sniff("src", MP4)); assert.equal(videoLimit(15), 40 * 1048576); assert.equal(videoLimit(30), 40 * 1048576); /* حد الـ bucket الحالي؛ يصبح 60MB عند ضبط ZAHLA_PROJECTS_BUCKET_BYTES */
  assert.equal(sanitizeProject({ format: "3:2", dur: 10 }), null); assert.equal(sanitizeProject({ format: "1:1", dur: 10, title: "x".repeat(200) }).title.length, 70);
  const a = fake(); assert.equal((await listProjects(a, "ghost")).code, "no_shop"); assert.equal((await finalizeSave(a, "u1", { id: crypto.randomUUID(), project: P, sha256: sha("2"), src_sha256: SRC }, { head: heads(a) })).code, "files_missing");
});

test("snapshot trash: kept 7 days (not swept at 2h), swept after 8 days; never counted in the pending-upload cap", async () => {
  const a = fake(); const r = await save(a, "u1"); await removeProject(a, "u1", r.id); const tr = () => [...a.files.keys()].filter((p) => p.includes("/trash/"));
  const k = tr()[0], f = a.files.get(k); a.files.delete(k); const k2 = k.replace(/-\d+\.png$/, `-${OLD}.png`); a.files.set(k2, { ...f, size: LIMITS.maxPendingBytes + 1 });
  await listProjects(a, "u1"); assert.equal(tr().length, 1); // عمره ساعتان فقط
  const i = await initSave(a, "u1", { project: P, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 1e5, sha256: sha("b"), src_sha256: sha("6") }); assert.ok(i.ok); // السلة لا تُحسب في سقف الرفع
  a.files.delete(k2); a.files.set(k.replace(/-\d+\.png$/, `-${OLD8D}.png`), { ...f }); await listProjects(a, "u1"); assert.equal(tr().length, 0);
});
test("lost snapshot is restored from trash on list and on re-save (original identity preserved)", async () => {
  const a = fake(); const r1 = await save(a, "u1"); const path = srcP(SRC); const f = a.files.get(path); a.files.delete(path); a.files.set(`studio/${S1}/trash/${SRC}-${Date.now()}.png`, f);
  const it = (await listProjects(a, "u1")).items[0]; assert.ok(it.src_url); assert.equal(it.src_missing, false); assert.ok(a.files.has(path)); assert.equal(r1.ok, true);
  const b = fake(); const q1 = await save(b, "u1"); const f2 = b.files.get(path); b.files.delete(path); b.files.set(`studio/${S1}/trash/${SRC}-${Date.now()}.png`, f2); const q2 = await save(b, "u1", { ...P, title: "ب" }, sha("b")); assert.ok(q2.ok); assert.equal(q2.warn, undefined); assert.ok(b.files.has(path)); assert.equal(q1.ok, true);
});
test("idempotent finalize: replaying the same request after a lost response creates no second project (also with replace)", async () => {
  const a = fake(); const i = await initSave(a, "u1", { project: P, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 4e5, sha256: sha("c"), src_sha256: SRC }); a.files.set(i.upload.video.path, { size: 1e6, head: MP4, at: Date.now() }); a.files.set(i.upload.thumb.path, { size: 1e4, head: JPG, at: Date.now() }); a.files.set(i.upload.src.path, { size: 4e5, head: PNG, at: Date.now() });
  const body = { id: i.id, project: P, sha256: sha("c"), src_sha256: SRC }; const f1 = await finalizeSave(a, "u1", body, { head: heads(a) }), f2 = await finalizeSave(a, "u1", body, { head: heads(a) }); assert.ok(f1.ok && f2.ok); assert.equal(f1.id, f2.id); assert.equal(f2.replayed, true); assert.equal(a.db.ad_videos.length, 1);
  const o = fake(); const old = await save(o, "u1"); const j = await initSave(o, "u1", { project: P, video_bytes: 1e6, thumb_bytes: 1e4, src_bytes: 4e5, sha256: sha("d"), src_sha256: SRC, replace_id: old.id }); o.files.set(j.upload.video.path, { size: 1e6, head: MP4, at: Date.now() }); o.files.set(j.upload.thumb.path, { size: 1e4, head: JPG, at: Date.now() });
  const b2 = { id: j.id, project: P, sha256: sha("d"), src_sha256: SRC, replace_id: old.id }; const g1 = await finalizeSave(o, "u1", b2, { head: heads(o) }), g2 = await finalizeSave(o, "u1", b2, { head: heads(o) }); assert.equal(g1.id, g2.id); assert.equal(o.db.ad_videos.length, 1);
});
test("owner identity is enforced down to the DB function (wrong owner id → forbidden, nothing created)", async () => {
  const a = fake(); const r = await a.rpc("zahla_studio_commit", { p_shop: S1, p_owner: "u2", p_row: { product_id: PR1, prompt: JSON.stringify({ files: { video: "x" } }) }, p_replace: null, p_max_projects: 30, p_max_bytes: 1e9 }); assert.equal(r.data.code, "forbidden"); assert.equal(a.db.ad_videos.length, 0);
});

test("art-direction fields: styles/seen/brandShow survive sanitize, garbage dropped, fits prompt limit", () => {
  const base = { format: "1:1", dur: 15, product: { id: null }, title: "x" };
  const ok = sanitizeProject({ ...base, styles: ["marble", "cafe", "street"], seen: ["sunlit", "billboard", "bad id!"], brandShow: { logo: 1, phone: true, evil: true } });
  assert.deepEqual(ok.styles, ["marble", "cafe", "street"]); assert.deepEqual(ok.seen, ["sunlit", "billboard"]);
  assert.equal(ok.brandShow.logo, true); assert.equal(ok.brandShow.phone, true); assert.equal(ok.brandShow.whatsapp, false); assert.equal("evil" in ok.brandShow, false);
  assert.equal(sanitizeProject({ ...base, styles: ["marble", "cafe"] }).styles, null);
  assert.equal(sanitizeProject({ ...base, styles: "x", seen: "y", brandShow: 5 }).brandShow, null);
  const big = sanitizeProject({ ...base, desc: "د".repeat(400), sub: "د".repeat(90), features: ["ا".repeat(24), "ا".repeat(24), "ا".repeat(24)], styles: ["a".repeat(20), "b".repeat(20), "c".repeat(20)], seen: Array(40).fill("z".repeat(20)), brandShow: { logo: 1, name: 1, price: 1, order: 1, phone: 1, whatsapp: 1, social: 1, website: 1 } });
  assert.ok(big.seen.length <= 24); assert.ok(JSON.stringify(big).length < 3500);
});

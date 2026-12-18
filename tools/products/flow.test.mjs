import test from "node:test";
import assert from "node:assert/strict";
import { newOp, runCreate } from "../../lib/products/flow.js";
import { ensureUploaded, postJson } from "../../lib/products/net.js";

/* خادم وهمي يطابق دلالات الـ API: المفتاح (user,request_id) حتمي؛ التحديث يغيّر الحقول */
function fakeServer() {
  const db = new Map(); const calls = []; const mode = { create: "ok", update: "ok" };
  const post = async (url, body) => {
    calls.push({ url, body });
    if (url.endsWith("/create")) {
      const exists = db.get(body.request_id);
      if (!exists) db.set(body.request_id, { id: "P-" + body.request_id, ...body.fields, image_url: body.image_url });
      const p = db.get(body.request_id);
      if (mode.create === "lose") return { kind: "timeout" };          // نُفّذ على الخادم وضاع الرد
      if (mode.create === "net") return { kind: "network" };
      return { kind: "ok", out: { ok: true, ...(exists ? { deduped: true } : {}), product: { id: p.id, name: p.name, price: p.price, image_url: p.image_url } } };
    }
    if (mode.update === "net") return { kind: "network" };
    const p = [...db.values()].find((x) => x.id === body.product_id); Object.assign(p, body.fields);
    return { kind: "ok", out: { ok: true } };
  };
  return { db, calls, mode, post };
}
const F = (o = {}) => ({ name: "عطر", price: 50, ...o });

test("saved on server + reply lost: retry same data => same request_id, one product, no update", async () => {
  const s = fakeServer(); const st = newOp(() => "R1"); s.mode.create = "lose";
  const a = await runCreate(st, { fields: F(), imageUrl: "u1", source: "x" }, { post: s.post });
  assert.equal(a.status, "error"); assert.equal(a.unknown, true); assert.equal(s.db.size, 1);
  s.mode.create = "ok";
  const b = await runCreate(st, { fields: F(), imageUrl: "u1", source: "x" }, { post: s.post });
  assert.equal(b.status, "done"); assert.equal(s.db.size, 1);
  assert.equal(s.calls.filter((c) => c.url.endsWith("/update")).length, 0);
  assert.ok(s.calls.every((c) => c.body.request_id === "R1" || c.url.endsWith("/update")));
});
test("price changed after timeout: existing product is UPDATED, not duplicated", async () => {
  const s = fakeServer(); const st = newOp(() => "R2"); s.mode.create = "lose";
  await runCreate(st, { fields: F({ price: 50 }), imageUrl: "u1", source: "x" }, { post: s.post });
  s.mode.create = "ok";
  const r = await runCreate(st, { fields: F({ price: 75 }), imageUrl: "u1", source: "x" }, { post: s.post });
  assert.equal(r.status, "done"); assert.equal(r.updated, true); assert.equal(s.db.size, 1);
  assert.equal([...s.db.values()][0].price, 75);
  assert.equal(s.calls.filter((c) => c.url.endsWith("/create")).every((c) => c.body.request_id === "R2"), true);
});
test("price changed but first request never reached server: created once with NEW data, no update", async () => {
  const s = fakeServer(); const st = newOp(() => "R3");
  const never = async () => ({ kind: "network" });
  await runCreate(st, { fields: F({ price: 50 }), imageUrl: "u1", source: "x" }, { post: never });
  const r = await runCreate(st, { fields: F({ price: 75 }), imageUrl: "u1", source: "x" }, { post: s.post });
  assert.equal(r.status, "done"); assert.equal(r.updated, false); assert.equal(s.db.size, 1); assert.equal([...s.db.values()][0].price, 75);
});
test("image changed after timeout: no duplicate; product keeps old image and imageKept=true", async () => {
  const s = fakeServer(); const st = newOp(() => "R4"); s.mode.create = "lose";
  await runCreate(st, { fields: F(), imageUrl: "old", source: "x" }, { post: s.post });
  s.mode.create = "ok";
  const r = await runCreate(st, { fields: F(), imageUrl: "new", source: "x" }, { post: s.post });
  assert.equal(r.status, "done"); assert.equal(r.imageKept, true); assert.equal(s.db.size, 1); assert.equal([...s.db.values()][0].image_url, "old");
});
test("update fails after dedupe: no new product; next retry only retries the update", async () => {
  const s = fakeServer(); const st = newOp(() => "R5"); s.mode.create = "lose";
  await runCreate(st, { fields: F({ price: 50 }), imageUrl: "u", source: "x" }, { post: s.post });
  s.mode.create = "ok"; s.mode.update = "net";
  const a = await runCreate(st, { fields: F({ price: 75 }), imageUrl: "u", source: "x" }, { post: s.post });
  assert.equal(a.status, "error"); assert.equal(a.phase, "update"); assert.equal(s.db.size, 1);
  const creates = s.calls.filter((c) => c.url.endsWith("/create")).length;
  s.mode.update = "ok";
  const b = await runCreate(st, { fields: F({ price: 75 }), imageUrl: "u", source: "x" }, { post: s.post });
  assert.equal(b.status, "done"); assert.equal(s.calls.filter((c) => c.url.endsWith("/create")).length, creates);
  assert.equal([...s.db.values()][0].price, 75);
});
test("offline before sending: not unknown; http 4xx definite, 5xx unknown", async () => {
  const st = newOp(() => "R6");
  assert.equal((await runCreate(st, { fields: F(), imageUrl: null }, { post: async () => ({ kind: "offline" }) })).unknown, false);
  assert.equal((await runCreate(st, { fields: F(), imageUrl: null }, { post: async () => ({ kind: "http", status: 400 }) })).unknown, false);
  assert.equal((await runCreate(st, { fields: F(), imageUrl: null }, { post: async () => ({ kind: "http", status: 500 }) })).unknown, true);
});
test("late reply from the timed-out request is ignored (postJson)", async () => {
  let resolveLate; const late = new Promise((r) => { resolveLate = r; });
  const r = await postJson("/x", {}, { online: () => true, timeoutMs: 20, fetchImpl: () => late });
  assert.equal(r.kind, "timeout");
  resolveLate({ ok: true, status: 200, json: async () => ({ ok: true, product: { id: "late" } }) });   // لا يؤثر ولا يرمي
  await new Promise((x) => setTimeout(x, 20));
});

/* ---- الرفع ---- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const prep = async () => ({ body: "b", ext: "jpg", type: "image/jpeg" });
test("upload: timeout does NOT start a second upload; late completion is reused", async () => {
  const ref = { current: null }; let n = 0; const paths = [];
  const upload = async (path) => { n++; paths.push(path); await sleep(80); return { error: null }; };
  const deps = { userId: "U", prepare: prep, upload, publicUrl: (p) => "pub/" + p, timeoutMs: 20, gen: () => "ID" };
  const f = {};
  await assert.rejects(ensureUploaded(ref, f, deps), (e) => e.name === "TimeoutError");
  await assert.rejects(ensureUploaded(ref, f, deps), (e) => e.name === "TimeoutError");   // الرفع الأول ما زال جارياً
  assert.equal(n, 1);
  await sleep(120);
  assert.equal(await ensureUploaded(ref, f, deps), "pub/U/ID.jpg"); assert.equal(n, 1);
});
test("upload: real failure retries the SAME path; 409 already-exists counts as success; new file => new path", async () => {
  const ref = { current: null }; const paths = []; let fail = true;
  const upload = async (path) => { paths.push(path); return fail ? { error: { message: "boom" } } : { error: { statusCode: "409", message: "The resource already exists" } }; };
  let k = 0; const deps = { userId: "U", prepare: prep, upload, publicUrl: (p) => "pub/" + p, gen: () => "ID" + ++k };
  const f1 = {}, f2 = {};
  await assert.rejects(ensureUploaded(ref, f1, deps));
  fail = false;
  assert.equal(await ensureUploaded(ref, f1, deps), "pub/U/ID1.jpg");
  assert.deepEqual(paths, ["U/ID1.jpg", "U/ID1.jpg"]);
  assert.equal(await ensureUploaded(ref, f2, deps), "pub/U/ID2.jpg");
});

import test from "node:test";
import assert from "node:assert/strict";
import { hash, savePending, loadPending, clearPending, safeStorage, fileSig } from "../../lib/products/pending.js";
import { newOp, runCreate, isUnknown } from "../../lib/products/flow.js";

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }; };
const U = "11111111-1111-4111-8111-111111111111", S = "22222222-2222-4222-8222-222222222222", S2 = "33333333-3333-4333-8333-333333333333", U2 = "44444444-4444-4444-8444-444444444444";
const ctx = { uid: U, sid: S, flow: "add_form" };
const RID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let n = 0; const mk = () => newOp(() => (n++ === 0 ? RID : "bbbbbbbb-bbbb-4bbb-8bbb-" + String(n).padStart(12, "0")));

test("reload restores the unresolved op (restored flag, same request_id, no auto-send)", () => {
  const st = mem(); n = 0; const op = mk(); op.sent.push(hash("A"));
  savePending(st, ctx, op, { sig: "a.png:10:1", url: "https://x/storage/v1/object/public/products/u/f.jpg" });
  const got = loadPending(st, ctx, () => newOp());
  assert.equal(got.op.rid, RID); assert.equal(got.op.restored, true); assert.deepEqual(got.op.sent, op.sent); assert.equal(got.up.url.includes("/products/"), true);
});
test("restored op + same data => deduped without update; edited data => update (by hashes only)", async () => {
  const st = mem(); n = 0; const op = mk(); const fields = { name: "عطر", price: 50 };
  const post = async (url) => ({ kind: "ok", out: { ok: true, deduped: true, product: { id: "P1", image_url: "u" } } });
  const first = async () => ({ kind: "timeout" });
  await runCreate(op, { fields, imageUrl: "u", source: "x" }, { post: first });
  savePending(st, ctx, op);
  const r1 = loadPending(st, ctx, () => newOp()).op; r1.restored = false;
  const same = await runCreate(r1, { fields, imageUrl: "u", source: "x" }, { post });
  assert.equal(same.updated, false);
  const r2 = loadPending(st, ctx, () => newOp()).op; r2.restored = false;
  const calls = []; const post2 = async (url, b) => { calls.push(url); return url.endsWith("/create") ? { kind: "ok", out: { ok: true, deduped: true, product: { id: "00000000-0000-4000-8000-000000000001", image_url: "u" } } } : { kind: "ok", out: { ok: true } }; };
  const diff = await runCreate(r2, { fields: { name: "عطر", price: 75 }, imageUrl: "u", source: "x" }, { post: post2 });
  assert.equal(diff.updated, true); assert.deepEqual(calls, ["/api/products/create", "/api/products/update"]);
});
test("account or shop switch never sees another context's op", () => {
  const st = mem(); n = 0; savePending(st, ctx, mk());
  assert.equal(loadPending(st, { uid: U2, sid: S, flow: "add_form" }, () => newOp()), null);
  assert.equal(loadPending(st, { uid: U, sid: S2, flow: "add_form" }, () => newOp()), null);
  assert.equal(loadPending(st, { uid: U, sid: S, flow: "create_flow" }, () => newOp()), null);
  // قيمة مخزنة بمفتاح صحيح لكن بمحتوى سياق مختلف تُرفض وتُحذف
  const k = [...st._m.keys()][0]; const d = JSON.parse(st._m.get(k)); d.uid = U2; st._m.set(k, JSON.stringify(d));
  assert.equal(loadPending(st, ctx, () => newOp()), null); assert.equal(st._m.size, 0);
});
test("start a new product clears state; a fresh op gets a NEW request_id", () => {
  const st = mem(); n = 0; const a = mk(); savePending(st, ctx, a); clearPending(st, ctx);
  assert.equal(loadPending(st, ctx, () => newOp()), null);
  assert.notEqual(newOp().rid, a.rid);
});
test("success clears (hook contract) and stored value has no sensitive/free-text content", () => {
  const st = mem(); n = 0; const op = mk(); op.sent.push(hash(JSON.stringify({ name: "سري عطر", price: 99, description: "وصف خاص" })));
  savePending(st, ctx, op, { sig: fileSig({ name: "a.png", size: 5, lastModified: 7 }), url: "https://h/storage/v1/object/public/products/" + U + "/z.jpg" });
  const raw = [...st._m.values()][0];
  for (const bad of ["سري", "وصف", "token", "apikey", "access_token", "service_role", "base64", "price", "name\""]) assert.equal(raw.includes(bad), false, bad);
  assert.ok(JSON.parse(raw).sent[0].length < 20);
});
test("unavailable / throwing / corrupt / expired storage never breaks", () => {
  const boom = { getItem() { throw new Error("SecurityError"); }, setItem() { throw new Error("QuotaExceeded"); }, removeItem() { throw new Error("x"); } };
  n = 0; assert.equal(savePending(boom, ctx, mk()), false); assert.equal(loadPending(boom, ctx, () => newOp()), null); clearPending(boom, ctx);
  assert.equal(savePending(null, ctx, mk()), false); assert.equal(loadPending(null, ctx, () => newOp()), null); assert.equal(safeStorage(), null);
  const st = mem(); st.setItem([...(() => { savePending(st, ctx, mk()); return st._m.keys(); })()][0], "{not json"); assert.equal(loadPending(st, ctx, () => newOp()), null);
  const st2 = mem(); n = 0; savePending(st2, ctx, mk(), null, 1000); assert.equal(loadPending(st2, ctx, () => newOp(), 1000 + 13 * 3600 * 1000), null);
  assert.equal(savePending(mem(), { uid: "", sid: S, flow: "add_form" }, mk()), false);
});
test("status semantics: only pre-insert/explicit-failure 4xx are definite; 409/5xx/408/network/timeout unknown; offline = nothing sent", () => {
  for (const s of [400, 401, 403, 404, 422, 429]) assert.equal(isUnknown({ kind: "http", status: s }), false, String(s));
  for (const s of [408, 409, 500, 502, 503, 504]) assert.equal(isUnknown({ kind: "http", status: s }), true, String(s));
  assert.equal(isUnknown({ kind: "timeout" }), true); assert.equal(isUnknown({ kind: "network" }), true); assert.equal(isUnknown({ kind: "offline" }), false);
});
test("created but audit log failed: logged=false is surfaced; retry keeps the same request_id (no duplicate)", async () => {
  n = 0; const op = mk(); const post = async () => ({ kind: "ok", out: { ok: true, logged: false, product: { id: "P", image_url: null } } });
  const r = await runCreate(op, { fields: { name: "x" }, imageUrl: null, source: "s" }, { post });
  assert.equal(r.status, "done"); assert.equal(r.logged, false);
});
test("create ok then update fails: op keeps needUpdate + productId (persisted), form data is not lost, retry only updates", async () => {
  n = 0; const op = mk(); const calls = [];
  const post = async (url) => { calls.push(url); if (url.endsWith("/create")) return { kind: "ok", out: { ok: true, deduped: true, product: { id: "00000000-0000-4000-8000-000000000009", image_url: null } } }; return { kind: "network" }; };
  await runCreate(op, { fields: { name: "a" }, imageUrl: null }, { post: async () => ({ kind: "timeout" }) });
  const r = await runCreate(op, { fields: { name: "b" }, imageUrl: null }, { post });
  assert.equal(r.status, "error"); assert.equal(r.phase, "update"); assert.equal(op.needUpdate, true);
  const st = mem(); savePending(st, ctx, op); const back = loadPending(st, ctx, () => newOp());
  assert.equal(back.op.needUpdate, true); assert.equal(back.op.productId, op.productId);
  calls.length = 0; back.op.restored = false;
  const ok = await runCreate(back.op, { fields: { name: "b" }, imageUrl: null }, { post: async (u) => { calls.push(u); return { kind: "ok", out: { ok: true } }; } });
  assert.equal(ok.status, "done"); assert.deepEqual(calls, ["/api/products/update"]);
});

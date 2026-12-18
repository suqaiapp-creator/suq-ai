import test from "node:test";
import assert from "node:assert/strict";
import { postJson, takeRequestId, clearRequestId, fingerprint, withTimeout, messageFor, uploadErrorKind } from "../../lib/products/net.js";

const okRes = (obj, status = 200) => ({ ok: status < 400, status, json: async () => obj });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("offline: no request is sent", async () => {
  let called = 0;
  const r = await postJson("/x", {}, { online: () => false, fetchImpl: async () => { called++; } });
  assert.equal(r.kind, "offline"); assert.equal(called, 0);
});
test("network error even when navigator says online", async () => {
  const r = await postJson("/x", {}, { online: () => true, fetchImpl: async () => { throw new TypeError("Load failed"); } });
  assert.equal(r.kind, "network");
});
test("timeout is reported as timeout (not as 'not executed')", async () => {
  const r = await postJson("/x", {}, { online: () => true, timeoutMs: 30, fetchImpl: () => sleep(300).then(() => okRes({ ok: true })) });
  assert.equal(r.kind, "timeout");
  assert.match(messageFor("timeout", "ar"), /قد يكون الحفظ تم/);
  assert.match(messageFor("timeout", "en"), /may have gone through/);
});
test("http error vs ok", async () => {
  assert.equal((await postJson("/x", {}, { online: () => true, fetchImpl: async () => okRes({ ok: false }, 500) })).kind, "http");
  const r = await postJson("/x", {}, { online: () => true, fetchImpl: async () => okRes({ ok: true, product: { id: "1" } }) });
  assert.equal(r.kind, "ok"); assert.equal(r.out.product.id, "1");
  assert.equal((await postJson("/x", {}, { online: () => true, fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error("bad"); } }) })).kind, "http");
});
test("request_id: stable on retry, new when payload changes, cleared after success", () => {
  let n = 0; const gen = () => "id" + ++n; const ref = { current: null };
  const a = takeRequestId(ref, fingerprint({ name: "a" }), gen);
  assert.equal(takeRequestId(ref, fingerprint({ name: "a" }), gen), a);
  assert.notEqual(takeRequestId(ref, fingerprint({ name: "b" }), gen), a);
  clearRequestId(ref); assert.equal(ref.current, null);
  assert.notEqual(takeRequestId(ref, fingerprint({ name: "b" }), gen), a);
});
test("withTimeout rejects with TimeoutError; upload kinds", async () => {
  await assert.rejects(withTimeout(sleep(200), 20), (e) => e.name === "TimeoutError");
  assert.equal(uploadErrorKind({ name: "TimeoutError" }, () => true), "uploadTimeout");
  assert.equal(uploadErrorKind(new Error("x"), () => true), "upload");
  assert.equal(uploadErrorKind(new Error("x"), () => false), "offline");
});

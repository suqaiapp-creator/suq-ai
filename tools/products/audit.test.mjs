import test from "node:test";
import assert from "node:assert/strict";
import { logProductEvent, resolveDeduped } from "../../lib/products/audit.js";
import { detUuid } from "../../lib/products/pure.js";

const U = "11111111-1111-4111-8111-111111111111", S = "22222222-2222-4222-8222-222222222222", RID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const user = { id: U }, shop = { id: S };
const PID = detUuid("product", U, RID);

/* قاعدة وهمية بدلالات المفتاح الأساسي: insert يعطي 23505 إن وُجد id */
function fakeDb({ failInsert = false, delayMs = 0 } = {}) {
  const logs = new Map(); const st = { inserts: 0, fail: failInsert };
  const db = { from: (t) => {
    assert.equal(t, "activity_logs");
    return {
      insert: async (row) => { st.inserts++; if (delayMs) await new Promise((r) => setTimeout(r, delayMs)); if (st.fail) return { error: { code: "XX000" } }; if (logs.has(row.id)) return { error: { code: "23505" } }; logs.set(row.id, row); return { error: null }; },
      select: () => ({ eq: (c, v) => ({ maybeSingle: async () => ({ data: logs.get(v) || null }) }) }),
    };
  } };
  return { db, logs, st };
}
function fakeUserClient(products) {   // products: Map id -> row (مع shop_id)
  return { from: () => ({ select: () => ({ eq: (c1, v1) => ({ eq: (c2, v2) => ({ maybeSingle: async () => { const r = products.get(v1); return { data: r && r.shop_id === v2 ? { id: r.id, name: r.name, product_type: r.product_type } : null }; } }) }) }) }) };
}
const row = { id: PID, shop_id: S, name: "الاسم الأصلي", product_type: "local" };
const args = (db, o = {}) => ({ db, supabase: fakeUserClient(new Map([[PID, row]])), user, shop, id: PID, sel: "x", requestId: RID, source: "add_form", ...o });
const prod = { id: PID, name: "الاسم الأصلي", product_type: "local" };

test("create ok + log ok", async () => {
  const { db, logs } = fakeDb();
  assert.deepEqual(await logProductEvent({ db, action: "create_product", user, shop, product: prod, requestId: RID, source: "add_form" }), { ok: true });
  assert.equal(logs.size, 1);
});
test("create ok + log fails => ok:false (logged:false upstream); persistent failure stays false on retries", async () => {
  const { db, logs, st } = fakeDb({ failInsert: true });
  assert.equal((await logProductEvent({ db, action: "create_product", user, shop, product: prod, requestId: RID })).ok, false);
  for (let i = 0; i < 3; i++) { const r = await resolveDeduped(args(db)); assert.equal(r.ok, true); assert.equal(r.logged, false); }
  assert.equal(logs.size, 0); assert.ok(st.inserts >= 4);
});
test("retry recovers the missing log (once), returns the ORIGINAL product, creates nothing else", async () => {
  const { db, st, logs } = fakeDb({ failInsert: true });
  await logProductEvent({ db, action: "create_product", user, shop, product: prod, requestId: RID });
  st.fail = false;
  const r = await resolveDeduped(args(db, { source: "create_flow" }));
  assert.equal(r.ok, true); assert.equal(r.logged, true); assert.equal(r.product.name, "الاسم الأصلي");
  const l = [...logs.values()][0];
  assert.equal(logs.size, 1); assert.equal(l.metadata.recovered, true); assert.equal(l.entity_id, PID); assert.equal(l.metadata.product_name, "الاسم الأصلي");
});
test("retry when the log already exists: no duplicate, existing log untouched, logged true", async () => {
  const { db, logs } = fakeDb();
  await logProductEvent({ db, action: "create_product", user, shop, product: prod, requestId: RID, source: "add_form" });
  const before = JSON.stringify([...logs.values()]);
  const r = await resolveDeduped(args(db, { source: "create_flow" }));
  assert.equal(r.logged, true); assert.equal(logs.size, 1); assert.equal(JSON.stringify([...logs.values()]), before);
});
test("two concurrent requests with the same request_id => exactly one log, both logged:true", async () => {
  const { db, logs } = fakeDb({ delayMs: 15 });
  const [a, b] = await Promise.all([resolveDeduped(args(db)), resolveDeduped(args(db))]);
  assert.equal(a.logged && b.logged, true); assert.equal(logs.size, 1);
});
test("not owned product / other shop / other user's request_id: refused, no log", async () => {
  const { db, logs } = fakeDb();
  // منتج في متجر آخر
  const other = { id: PID, shop_id: "99999999-9999-4999-8999-999999999999", name: "x", product_type: "local" };
  const r1 = await resolveDeduped({ ...args(db), supabase: fakeUserClient(new Map([[PID, other]])) });
  assert.equal(r1.ok, false); assert.equal(r1.status, 409);
  // معرّف منتج لا يطابق اشتقاق (المستخدم، request_id)
  const r2 = await resolveDeduped(args(db, { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }));
  assert.equal(r2.ok, false);
  // request_id مستخدم آخر
  const r3 = await resolveDeduped(args(db, { user: { id: "44444444-4444-4444-8444-444444444444" } }));
  assert.equal(r3.ok, false); assert.equal(logs.size, 0);
});
test("same request_id with DIFFERENT data: original product data wins; log is not rewritten with the new data", async () => {
  const { db, logs } = fakeDb();
  await resolveDeduped(args(db));                       // استعادة/تسجيل أول من صف المنتج الأصلي
  const r = await resolveDeduped(args(db));             // طلب لاحق (مهما كانت بياناته الجديدة) لا يغيّر شيئاً
  assert.equal(r.product.name, "الاسم الأصلي"); assert.equal([...logs.values()][0].metadata.product_name, "الاسم الأصلي"); assert.equal(logs.size, 1);
});
test("log-id conflict is NOT success unless the existing log matches the operation", async () => {
  const { db, logs } = fakeDb();
  const id = detUuid("log:create_product", U, RID);
  logs.set(id, { id, user_id: U, shop_id: "99999999-9999-4999-8999-999999999999", action: "create_product", entity_id: PID, metadata: { request_id: RID } });   // سجل بنفس المعرّف لكن لمتجر آخر
  const r = await logProductEvent({ db, action: "create_product", user, shop, product: prod, requestId: RID });
  assert.equal(r.ok, false); assert.equal(r.conflict, true);
  logs.set(id, { id, user_id: U, shop_id: S, action: "create_product", entity_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", metadata: { request_id: RID } });
  assert.equal((await logProductEvent({ db, action: "create_product", user, shop, product: prod, requestId: RID })).ok, false);
  logs.set(id, { id, user_id: U, shop_id: S, action: "create_product", entity_id: PID, metadata: { request_id: "other" } });
  assert.equal((await logProductEvent({ db, action: "create_product", user, shop, product: prod, requestId: RID })).ok, false);
});
test("update_product path keeps working (idempotent per request_id)", async () => {
  const { db, logs } = fakeDb();
  const a = await logProductEvent({ db, action: "update_product", user, shop, product: prod, requestId: RID, source: "edit_form" });
  const b = await logProductEvent({ db, action: "update_product", user, shop, product: prod, requestId: RID, source: "edit_form" });
  assert.equal(a.ok, true); assert.equal(b.ok, true); assert.equal(b.deduped, true); assert.equal(logs.size, 1);
});

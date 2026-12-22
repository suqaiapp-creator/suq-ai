import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";
register("./hooks.mjs", import.meta.url);
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "pk-fake";
const Z = (globalThis.__zt = { user: { id: "u1" }, userRpc: null, rpcs: [] });
const { POST } = await import("../../app/api/admin/points/[action]/route.js");
const U1 = "11111111-1111-4111-8111-111111111111", U2 = "22222222-2222-4222-8222-222222222222", K = "33333333-3333-4333-8333-333333333333";
const call = (action, body) => POST({ json: async () => body }, { params: Promise.resolve({ action }) });
const reset = (ret = { data: { ok: true, status: "executed" }, error: null }) => { Z.user = { id: "u1" }; Z.rpcs = []; Z.userRpc = async (n, a) => { Z.rpcs.push({ n, a }); return ret; }; };
const good = { target_user_id: U1, direction: "add", amount: 10, reason: "سبب كافٍ للاختبار", idempotency_key: K };

test("adjust: مدخلات صحيحة => RPC واحد بجلسة المستخدم وباسم الدالة الصحيح، والمعاملات مقيّدة", async () => {
  reset(); const r = await call("adjust", { ...good, metadata: { ui_action: "add", evil: "x", ticket_ref: "T-1" } });
  assert.equal(r.status, 200); assert.equal(Z.rpcs.length, 1); assert.equal(Z.rpcs[0].n, "request_points_adjustment");
  assert.deepEqual(Object.keys(Z.rpcs[0].a).sort(), ["p_amount", "p_direction", "p_idempotency_key", "p_metadata", "p_reason", "p_shop_id", "p_target_user_id"]);
  assert.deepEqual(Object.keys(Z.rpcs[0].a.p_metadata).sort(), ["ticket_ref", "ui_action"]);
});
test("adjust: مدخلات سيئة => 400 بلا RPC", async () => {
  const bads = [{ amount: 0 }, { amount: -5 }, { amount: "10" }, { amount: Infinity }, { amount: 2e9 }, { direction: "x" }, { target_user_id: "nope" }, { reason: "قصير" }, { idempotency_key: "k" }, { shop_id: "bad" }];
  for (const b of bads) { reset(); const r = await call("adjust", { ...good, ...b }); assert.equal(r.status, 400, JSON.stringify(b)); assert.equal(Z.rpcs.length, 0); }
});
test("غير مسجّل => 401 بلا RPC؛ فعل مجهول => 400", async () => {
  reset(); Z.user = null; assert.equal((await call("adjust", good)).status, 401); assert.equal(Z.rpcs.length, 0);
  reset(); assert.equal((await call("nope", good)).status, 400); assert.equal(Z.rpcs.length, 0);
});
test("decide / cancel / permissions: تحقق وربط صحيح", async () => {
  reset(); assert.equal((await call("decide", { request_id: U1, decision: "approve" })).status, 200); assert.equal(Z.rpcs[0].n, "decide_points_adjustment");
  reset(); assert.equal((await call("decide", { request_id: U1, decision: "maybe" })).status, 400);
  reset(); assert.equal((await call("cancel", { request_id: U1 })).status, 200); assert.equal(Z.rpcs[0].n, "cancel_points_adjustment_request");
  reset(); assert.equal((await call("permissions", { admin_user_id: U2, add_mode: "approval", deduct_mode: "denied", add_per_op_cap: 50, add_daily_cap: null })).status, 200);
  assert.equal(Z.rpcs[0].n, "set_admin_points_permissions"); assert.equal(Z.rpcs[0].a.p_can_self_adjust, false); assert.equal(Z.rpcs[0].a.p_add_per_op_cap, 50);
  for (const b of [{ add_mode: "all" }, { add_per_op_cap: -1 }, { add_daily_cap: "9" }, { can_self_adjust: "yes" }, { admin_user_id: "x" }]) {
    reset(); const r = await call("permissions", { admin_user_id: U2, add_mode: "denied", deduct_mode: "denied", ...b }); assert.equal(r.status, 400, JSON.stringify(b)); assert.equal(Z.rpcs.length, 0);
  }
});
test("رفض DB يُعاد 502 برسالة عربية آمنة، وخطأ غير عربي يُخفى", async () => {
  reset({ data: null, error: { message: "متاح لحساب Super Admin نشط فقط" } }); let r = await call("decide", { request_id: U1, decision: "approve" });
  assert.equal(r.status, 502); assert.match(r.data.error, /Super Admin/);
  reset({ data: null, error: { message: "relation public.secret does not exist" } }); r = await call("decide", { request_id: U1, decision: "approve" });
  assert.equal(r.status, 502); assert.ok(!JSON.stringify(r.data).includes("secret"));
});
test("لا مفتاح service ولا استدعاء مباشر للجداول في المسار", () => {
  const src = readFileSync(new URL("../../app/api/admin/points/[action]/route.js", import.meta.url), "utf8");
  assert.ok(!/SERVICE_ROLE|service_role|createClient\(|\.from\(/.test(src));
});
test("تقييد المعدل: أكثر من 30 طلباً/دقيقة => 429", async () => {
  reset(); Z.user = { id: "rl-user" }; let last; for (let i = 0; i < 32; i++) last = await call("cancel", { request_id: U1 });
  assert.equal(last.status, 429);
});

import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";
import { gitBlobSha, sha256Hex } from "../../lib/ai-employee/github-write-guard.js";

register("./hooks.mjs", import.meta.url);
const TOKEN = "ghp_FAKE_TEST_TOKEN_0123456789";
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "svc-fake-key";
process.env.GITHUB_TOKEN = TOKEN;
const Z = (globalThis.__zt = { user: { id: "u1" }, db: null, service: null, calls: [], rpcCalls: [], rpcError: null });
const OWNER = "suqaiapp-creator", REPO = "suq-ai", WB = "walm-write";
const OLD = "old\n", NEW = "new\n", CID = "11111111-1111-1111-1111-111111111111";
const b64 = (s) => Buffer.from(s, "utf8").toString("base64");

function world({ approved = false, path = "docs/guide.md", superAdmin = true } = {}) {
  Z.calls = []; Z.rpcCalls = []; Z.rpcError = null;
  Z.db = {
    profiles: [{ id: "u1", is_super_admin: superAdmin, account_status: "active" }],
    ai_employee_commands: [{ id: CID, command_type: "edit_files", status: "pending", approval_status: approved ? "approved" : "pending", input_data: { path, new_content: NEW } }],
  };
  const rows = (n, f) => (Z.db[n] || []).filter((r) => Object.entries(f).every(([k, v]) => r[k] === v));
  Z.service = {
    from: (n) => ({ select() { const q = { f: {} }; q.eq = (c, v) => { q.f[c] = v; return q; };
      q.single = async () => { const r = rows(n, q.f); return r.length ? { data: { ...r[0] }, error: null } : { data: null, error: { message: "nf" } }; }; return q; } }),
    async rpc(name, a) { Z.rpcCalls.push({ name, a }); return Z.rpcError ? { data: null, error: { message: Z.rpcError } } : { data: { success: true, bound: true, context_fp: "f".repeat(64), operation: "restore_file", restored_sha256: "r".repeat(64), target_command_id: "t1" }, error: null }; },
  };
}
globalThis.fetch = async (url, opts = {}) => {
  const method = (opts.method || "GET").toUpperCase(); Z.calls.push({ url, method, redirect: opts.redirect });
  const u = new URL(url); assert.equal(u.host, "api.github.com");
  const res = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
  const base = `/repos/${OWNER}/${REPO}`;
  if (u.pathname === base) return res(200, { full_name: `${OWNER}/${REPO}`, default_branch: "main" });
  if (u.pathname === `${base}/branches/${WB}`) return res(200, { name: WB });
  if (u.pathname.startsWith(`${base}/branches/`)) return res(404, {});
  if (u.pathname.startsWith(`${base}/contents/`)) return res(200, { sha: gitBlobSha(OLD), content: b64(OLD) });
  return res(404, {});
};
for (const k of ["error", "info", "warn", "log"]) console[k] = () => {};
const KEYS = ["VERCEL_ENV", "ZAHLA_ALLOW_GITHUB_WRITES", "ZAHLA_GITHUB_WRITE_BRANCHES", "GITHUB_OWNER", "GITHUB_REPO", "GITHUB_BRANCH"];
function env(over = {}) { for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, { VERCEL_ENV: "production", ZAHLA_ALLOW_GITHUB_WRITES: "1", ZAHLA_GITHUB_WRITE_BRANCHES: WB, GITHUB_OWNER: OWNER, GITHUB_REPO: REPO, GITHUB_BRANCH: WB }, over); }
const { POST } = await import("../../app/api/admin/ai-employee/bind-write/route.js");
const call = (b = { command_id: CID }) => POST({ json: async () => b });

test("bind: المسار السعيد — يقرأ فقط (GET) ويسجّل الفرع وSHA وبصمة المحتوى عبر RPC", async () => {
  world(); env();
  const r = await call();
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(Z.rpcCalls.map((c) => [c.name, c.a.p_branch, c.a.p_base_sha, c.a.p_content_sha256, c.a.p_user_id]), [["bind_ai_employee_write_context", WB, gitBlobSha(OLD), sha256Hex(NEW), "u1"]]);
  assert.equal(Z.rpcCalls[0].a.p_repo, `${OWNER}/${REPO}`);
  assert.equal(r.data.context.context_fp, "f".repeat(64)); assert.equal(r.data.context.base_sha, gitBlobSha(OLD)); assert.equal(r.data.context.repo, `${OWNER}/${REPO}`);
  assert.ok(Z.calls.length > 0 && Z.calls.every((c) => c.method === "GET" && c.redirect === "error"));
});
test("bind: بيئة غير Production/أعلام مغلقة => 403 بلا أي اتصال ولا RPC", async () => {
  for (const over of [{ VERCEL_ENV: "preview" }, { ZAHLA_ALLOW_GITHUB_WRITES: undefined }, { GITHUB_BRANCH: "main", ZAHLA_GITHUB_WRITE_BRANCHES: "main" }, { GITHUB_BRANCH: undefined }]) {
    world(); env(over); for (const [k, v] of Object.entries(over)) if (v === undefined) delete process.env[k];
    const r = await call(); assert.equal(r.status, 403, JSON.stringify(over)); assert.equal(Z.rpcCalls.length, 0); assert.equal(Z.calls.length, 0);
  }
});
test("bind: أمر غير معتمد أو مسار ممنوع أو غير Super Admin => رفض بلا RPC", async () => {
  world({ approved: true }); env(); assert.equal((await call()).status, 409); assert.equal(Z.rpcCalls.length, 0);
  world({ path: "app/api/admin/ai-employee/execute/route.js" }); env(); assert.equal((await call()).status, 403); assert.equal(Z.rpcCalls.length, 0);
  world({ superAdmin: false }); env(); assert.equal((await call()).status, 403); assert.equal(Z.rpcCalls.length, 0);
});
test("bind: رفض DB (بصمة/ربط سابق) يُعاد 409 ولا يتسرب التوكن", async () => {
  world(); env(); Z.rpcError = "بصمة المحتوى لا تطابق الاعتماد";
  const r = await call(); assert.equal(r.status, 409); assert.ok(!JSON.stringify(r).includes(TOKEN));
});
test("bind: لا طرق كتابة في المسار (ثابت)", () => {
  const src = readFileSync(new URL("../../app/api/admin/ai-employee/bind-write/route.js", import.meta.url), "utf8");
  assert.ok(!/method:\s*"(PUT|POST|PATCH|DELETE)"/.test(src));
});

test("bind: أمر rollback معلّق يُربط عبر دالة rollback ويعيد السياق (قراءة فقط)", async () => {
  world(); env();
  Z.db.ai_employee_commands[0] = { id: CID, command_type: "rollback", status: "pending", approval_status: "pending", input_data: { mode: "rollback", path: "docs/guide.md", target_command_id: "t1" } };
  const r = await call();
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(Z.rpcCalls.map((c) => c.name), ["bind_ai_employee_rollback_context"]);
  assert.deepEqual(Object.keys(Z.rpcCalls[0].a).sort(), ["p_base_sha", "p_branch", "p_command_id", "p_repo", "p_user_id"]);
  assert.equal(r.data.context.type, "rollback"); assert.equal(r.data.context.target_command_id, "t1");
  assert.ok(Z.calls.every((c) => c.method === "GET"));
});
test("bind: أنواع أخرى (run_build) مرفوضة بلا RPC", async () => {
  world(); env(); Z.db.ai_employee_commands[0].command_type = "run_build";
  const r = await call(); assert.equal(r.status, 409); assert.equal(Z.rpcCalls.length, 0);
});

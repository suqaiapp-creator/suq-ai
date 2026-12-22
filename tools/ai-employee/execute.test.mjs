import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { gitBlobSha, sha256Hex } from "../../lib/ai-employee/github-write-guard.js";

register("./hooks.mjs", import.meta.url);

const TOKEN = "ghp_FAKE_TEST_TOKEN_0123456789";
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "svc-fake-key";
process.env.GITHUB_TOKEN = TOKEN;

/* ---------- عالم الاختبار (execute / edit_files) ---------- */
const Z = (globalThis.__zt = { user: { id: "u1" }, db: null, service: null, github: null, calls: [] });
const OWNER = "suqaiapp-creator", REPO = "suq-ai", WB = "walm-write";
const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
const OLD = "old content\n", NEW = "new content\n";

function freshWorld() {
  Z.db = {
    profiles: [{ id: "u1", is_super_admin: true, account_status: "active" }],
    ai_employees: [{ id: "e1", name: "walm", status: "active" }],
    ai_employee_capabilities: [{ ai_employee_id: "e1", capability_key: "edit_files", enabled: true, requires_approval: true, risk_level: "high" }],
    ai_employee_commands: [{
      id: "c1", command_type: "edit_files", status: "running", approval_status: "approved", requires_approval: true, ai_employee_id: "e1",
      requested_capabilities: ["edit_files"], execution_log: [],
      input_data: {
        path: "docs/guide.md", new_content: NEW, dry_run: false, edit_mode: "write", confirm_write: true,
        approved_operation: "edit_file", approved_path: "docs/guide.md", approved_repo: "suqaiapp-creator/suq-ai", approved_branch: WB,
        approved_content_sha256: sha256Hex(NEW), approved_base_sha: gitBlobSha(OLD),
      },
    }],
  };
  Z.github = { defaultBranch: "main", branches: new Set(["main", WB]), files: new Map([[`main:docs/guide.md`, OLD], [`${WB}:docs/guide.md`, OLD]]), writes: [] };
  Z.calls = [];
  const rows = (name, f) => (Z.db[name] || []).filter((r) => Object.entries(f).every(([k, v]) => r[k] === v));
  const tbl = (name) => ({
    select() {
      const q = { f: {} };
      q.eq = (c, v) => { q.f[c] = v; return q; };
      q.single = async () => { const r = rows(name, q.f); return r.length ? { data: { ...r[0] }, error: null } : { data: null, error: { message: "not found" } }; };
      q.maybeSingle = async () => { const r = rows(name, q.f); return { data: r.length ? { ...r[0] } : null, error: null }; };
      return q;
    },
    update(obj) { return { eq(c, v) { for (const r of Z.db[name] || []) if (r[c] === v) Object.assign(r, obj); return Promise.resolve({ error: null }); } }; },
  });
  Z.service = {
    from: tbl,
    async rpc(name, a) {
      const r = Z.db.ai_employee_commands.find((x) => x.id === a.p_command_id);
      if (name === "claim_ai_employee_execution") {
        if (r && r.status === "running" && !r.execution_token) { r.execution_token = a.p_execution_token; return { data: true, error: null }; }
        return { data: false, error: null };
      }
      if (name === "complete_ai_employee_command_secure") { r.status = "completed"; r.output_data = a.p_output_data; return { data: { success: true }, error: null }; }
      if (name === "fail_ai_employee_command_secure") { r.status = "failed"; r.error_message = a.p_error_message; return { data: { success: true }, error: null }; }
      return { data: null, error: { message: "unknown rpc " + name } };
    },
  };
}

globalThis.fetch = async (url, opts = {}) => {
  const method = (opts.method || "GET").toUpperCase();
  Z.calls.push({ url, method, auth: opts.headers?.Authorization, redirect: opts.redirect });
  const u = new URL(url);
  assert.equal(u.host, "api.github.com", "طلب إلى مضيف غير GitHub: " + url);
  const res = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
  const base = `/repos/${OWNER}/${REPO}`;
  if (u.pathname === base) return res(200, { full_name: `${OWNER}/${REPO}`, default_branch: Z.github.defaultBranch });
  let m = u.pathname.match(new RegExp(`^${base}/branches/(.+)$`));
  if (m) { const b = decodeURIComponent(m[1]); return Z.github.branches.has(b) ? res(200, { name: b, protected: false }) : res(404, { message: "Branch not found" }); }
  m = u.pathname.match(new RegExp(`^${base}/contents/(.+)$`));
  if (m) {
    const p = decodeURIComponent(m[1]);
    if (method === "GET") {
      const ref = u.searchParams.get("ref"); const c = Z.github.files.get(`${ref}:${p}`);
      return c === undefined ? res(404, { message: "Not Found" }) : res(200, { type: "file", path: p, encoding: "base64", content: b64(c), sha: gitBlobSha(c), size: Buffer.byteLength(c) });
    }
    const body = JSON.parse(opts.body);
    Z.github.writes.push({ method, path: p, branch: body.branch, sha: body.sha });
    const cur = Z.github.files.get(`${body.branch}:${p}`);
    if (cur === undefined || gitBlobSha(cur) !== body.sha) return res(409, { message: "sha mismatch" });
    Z.github.files.set(`${body.branch}:${p}`, Buffer.from(body.content, "base64").toString("utf8"));
    return res(200, { commit: { sha: "c".repeat(40) }, content: { sha: gitBlobSha(Buffer.from(body.content, "base64").toString("utf8")) } });
  }
  return res(404, { message: "Not Found" });
};
for (const k of ["error", "info", "warn", "log"]) console[k] = () => {};

const ENV_KEYS = ["VERCEL_ENV", "ZAHLA_ALLOW_GITHUB_WRITES", "ZAHLA_GITHUB_WRITE_BRANCHES", "GITHUB_OWNER", "GITHUB_REPO", "GITHUB_BRANCH"];
function prodEnv(over = {}) {
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, { VERCEL_ENV: "production", ZAHLA_ALLOW_GITHUB_WRITES: "1", ZAHLA_GITHUB_WRITE_BRANCHES: WB, GITHUB_OWNER: OWNER, GITHUB_REPO: REPO, GITHUB_BRANCH: WB }, over);
  for (const [k, v] of Object.entries(over)) if (v === undefined) delete process.env[k];
}
const { POST } = await import("../../app/api/admin/ai-employee/execute/route.js");
const call = async (body = { command_id: "c1" }) => POST({ json: async () => body });
const cmd = () => Z.db.ai_employee_commands[0];
const input = () => cmd().input_data;
const logEvents = () => (cmd().execution_log || []).map((l) => l.event);
const text = (res) => JSON.stringify({ res, db: Z.db, calls: Z.calls.map((c) => ({ ...c, auth: undefined })) });
const noWrites = () => { assert.equal(Z.github.writes.length, 0); assert.ok(!Z.calls.some((c) => c.method !== "GET")); };

async function blocked(label, env, code) {
  freshWorld(); prodEnv(env);
  const res = await call();
  assert.equal(res.status, 403, label + ": " + JSON.stringify(res.data));
  if (code) assert.equal(res.data.code, code, label);
  noWrites();
  assert.equal(cmd().status, "failed", label + ": لا يبقى running");
  assert.ok(!text(res).includes(TOKEN));
  return res;
}

/* ---------- 0) خط الأساس: بدون الأعلام لا شيء يُكتب ---------- */
test("المسار السعيد (Mock): PUT واحد على فرع الكتابة فقط، main لم يُمَسّ", async () => {
  freshWorld(); prodEnv(); const res = await call();
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.deepEqual(Z.github.writes.map((w) => [w.method, w.path, w.branch, w.sha]), [["PUT", "docs/guide.md", WB, gitBlobSha(OLD)]]);
  assert.equal(Z.github.files.get("main:docs/guide.md"), OLD, "main لم يُمَسّ");
  assert.equal(Z.github.files.get(`${WB}:docs/guide.md`), NEW);
  assert.equal(cmd().output_data.rollback.branch, WB, "snapshot يسجّل الفرع الفعلي");
  assert.equal(cmd().output_data.branch, WB);
  assert.ok(logEvents().includes("github_write_allowed"));
  assert.ok(Z.calls.every((c) => c.url.startsWith(`https://api.github.com/repos/${OWNER}/${REPO}`)));
});

/* ---------- 1) البيئة ---------- */
test("Preview/Development/محلي محجوبة", async () => {
  assert.equal((await blocked("preview", { VERCEL_ENV: "preview" })).data.code, "env_not_production");
  await blocked("dev", { VERCEL_ENV: "development" });
  await blocked("unset", { VERCEL_ENV: undefined });
});
test("Production بلا علم التفعيل محجوب (معطّل افتراضياً)", async () => { await blocked("noflag", { ZAHLA_ALLOW_GITHUB_WRITES: undefined }, "writes_disabled"); await blocked("flag-true", { ZAHLA_ALLOW_GITHUB_WRITES: "true" }); });
test("main/master/MAIN ممنوعة نهائياً حتى بكل الأعلام، ولا فرع افتراضي", async () => {
  for (const b of ["main", "MAIN", "master"]) await blocked(b, { GITHUB_BRANCH: b, ZAHLA_GITHUB_WRITE_BRANCHES: `${b},${WB}` }, "branch_forbidden");
  await blocked("nobranch", { GITHUB_BRANCH: undefined }, "branch_invalid");
  await blocked("not-allowlisted", { GITHUB_BRANCH: "x" }, "branch_not_allowlisted");
});
test("الفرع الافتراضي للمستودع على GitHub ممنوع حتى لو ليس main", async () => {
  freshWorld(); prodEnv(); Z.github.defaultBranch = WB; const res = await call();
  assert.equal(res.status, 403); noWrites(); assert.equal(cmd().status, "failed");
});
test("مستودع مختلف/غائب: حجب", async () => {
  await blocked("repo", { GITHUB_REPO: "other" }, "repo_mismatch"); await blocked("owner", { GITHUB_OWNER: "evil" }, "repo_mismatch"); await blocked("norepo", { GITHUB_REPO: undefined }, "repo_not_set");
});
test("فرع غير موجود: لا كتابة ولا إنشاء", async () => {
  freshWorld(); prodEnv(); Z.github.branches.delete(WB); const res = await call();
  assert.notEqual(res.status, 200); noWrites(); assert.equal(cmd().status, "failed");
});

/* ---------- 2) الاعتماد وربط البصمة ---------- */
test("غير معتمد = لا كتابة (حتى بكل الأعلام)", async () => {
  for (const st of ["pending", "rejected", "not_required", null]) { freshWorld(); prodEnv(); cmd().approval_status = st; const res = await call(); assert.notEqual(res.status, 200, String(st)); noWrites(); }
});
test("ربط الاعتماد: غياب أي حقل approved_* = رفض (الكتابة مغلقة حتى يُسجَّل الربط)", async () => {
  for (const k of ["approved_operation", "approved_path", "approved_repo", "approved_branch", "approved_content_sha256", "approved_base_sha"]) {
    freshWorld(); prodEnv(); delete input()[k]; const res = await call();
    assert.equal(res.status, 403, k); assert.equal(res.data.code, "approval_not_bound", k); noWrites(); assert.equal(cmd().status, "failed");
  }
});
test("تغيّر المحتوى بعد الاعتماد (new_content ≠ البصمة) = رفض", async () => {
  freshWorld(); prodEnv(); input().new_content = NEW + "// injected\n"; const res = await call();
  assert.equal(res.status, 403); assert.equal(res.data.code, "approval_binding_content"); noWrites();
});
test("تغيّر المسار/العملية/الفرع المعتمد = رفض", async () => {
  for (const [k, v, c] of [["approved_path", "docs/other.md", "approval_binding_path"], ["approved_branch", "other", "approval_binding_branch"], ["approved_operation", "delete_file", "approval_binding_operation"]]) {
    freshWorld(); prodEnv(); input()[k] = v; const res = await call(); assert.equal(res.status, 403, k); assert.equal(res.data.code, c, k); noWrites();
  }
});
test("تغيّر الملف الأساسي على الفرع بعد الاعتماد (base sha) = رفض", async () => {
  freshWorld(); prodEnv(); Z.github.files.set(`${WB}:docs/guide.md`, "changed by someone\n"); const res = await call();
  assert.equal(res.status, 403); assert.equal(res.data.code, "approval_binding_base"); noWrites();
});
test("لا إعادة استخدام: بعد الحجب أو النجاح الأمر ينتهي ولا يُنفَّذ ثانية", async () => {
  freshWorld(); prodEnv({ VERCEL_ENV: "preview" }); assert.equal((await call()).status, 403); prodEnv();
  const again = await call(); assert.notEqual(again.status, 200); noWrites();
  freshWorld(); prodEnv(); assert.equal((await call()).status, 200); const second = await call(); assert.notEqual(second.status, 200); assert.equal(Z.github.writes.length, 1);
});
test("تنفيذان متزامنان: كتابة واحدة فقط", async () => {
  freshWorld(); prodEnv(); const [a, b] = await Promise.all([call(), call()]);
  assert.equal(Z.github.writes.length, 1); assert.equal([a.status, b.status].filter((s) => s === 200).length, 1);
});

/* ---------- 3) المسارات: قائمة السماح الضيّقة وحماية المناطق الحساسة ---------- */
const setPath = (p) => { input().path = p; input().approved_path = p; Z.github.files.set(`main:${p}`, OLD); Z.github.files.set(`${WB}:${p}`, OLD); };
test("مسارات حساسة/خارج السماح: لا كتابة", async () => {
  const bad = ["package.json", ".env", "next.config.js", "vercel.json", "middleware.js", ".github/workflows/a.yml", "lib/security/paid-providers.js", "lib/supabase/client.js",
    "lib/ai-employee/github-write-guard.js", "lib/ai-employee/brain.js", "lib/ai-employee/tools.js", "app/api/admin/ai-employee/execute/route.js", "app/admin/page.js", "app/admin/ai-employee/page.js",
    "app/points/page.js", "lib/points-labels.js", "lib/ai-usage.js", "components/PaidGate.js", "components/useCaps.js", "components/AuthShell.js", "app/policies/page.js", "app/login/page.js",
    "lib/image-generator.js", "lib/video-generator.js", "lib/studio/a.js", "supabase/a.sql", "scripts/a.mjs", "docs/a.js", "docs/../package.json"];
  for (const p of bad) { freshWorld(); prodEnv(); setPath(p); const res = await call(); assert.notEqual(res.status, 200, p); noWrites(); assert.equal(cmd().status, "failed", p); }
});
test("مسارات داخل السماح الضيّق تمر", async () => {
  for (const p of ["docs/guide.md", "components/Button.js", "app/marketing/hero.js"]) { freshWorld(); prodEnv(); setPath(p); const res = await call(); assert.equal(res.status, 200, p + JSON.stringify(res.data)); }
});

/* ---------- 4) الوظائف غير الكتابية لا تتأثر ---------- */
test("Preview (dry_run) يعمل بلا أعلام وفي أي بيئة: لا كتابة ولا تحقق من الحارس", async () => {
  freshWorld(); prodEnv({ VERCEL_ENV: "preview", ZAHLA_ALLOW_GITHUB_WRITES: undefined }); Object.assign(input(), { dry_run: true, edit_mode: "preview", confirm_write: false });
  const res = await call(); assert.equal(res.status, 200, JSON.stringify(res.data)); noWrites(); assert.equal(res.data.output_data.mode, "preview");
});
test("القراءة (read_project_files) تعمل في Preview من main بلا حارس كتابة", async () => {
  freshWorld(); prodEnv({ VERCEL_ENV: "preview" }); cmd().command_type = "read_project_files"; cmd().requested_capabilities = ["read_project_files"];
  Z.db.ai_employee_capabilities.push({ ai_employee_id: "e1", capability_key: "read_project_files", enabled: true, requires_approval: false, risk_level: "low" });
  const res = await call(); assert.equal(res.status, 200, JSON.stringify(res.data)); noWrites();
  assert.ok(Z.calls.every((c) => c.method === "GET" && c.url.includes("ref=main")));
});

/* ---------- 5) أسرار + ثوابت ---------- */
test("لا أسرار في السجل/الرد (المسموح والمحجوب)", async () => {
  freshWorld(); prodEnv(); assert.ok(!text(await call()).includes(TOKEN)); assert.ok(!text(await call()).includes("svc-fake-key"));
  const entry = (await (async () => { freshWorld(); prodEnv({ VERCEL_ENV: "preview" }); await call(); return cmd().execution_log.find((l) => l.event === "github_write_blocked"); })());
  assert.deepEqual(Object.keys(entry.data).sort(), ["branch", "current_sha", "decision", "operation", "path", "reason_code", "repo", "target_command_id", "vercel_env"]);
});
test("التوكن لا يُرسل إلا إلى المستودع المثبّت (وبلا إعادة توجيه في الكتابة)", async () => {
  freshWorld(); prodEnv(); await call();
  assert.ok(Z.calls.every((c) => c.auth === `Bearer ${TOKEN}` && c.url.startsWith(`https://api.github.com/repos/${OWNER}/${REPO}`)));
  assert.ok(Z.calls.filter((c) => c.method !== "GET").every((c) => c.redirect === "error"));
});
const src = readFileSync(new URL("../../app/api/admin/ai-employee/execute/route.js", import.meta.url), "utf8");
test("ثابت: execute — نقطة كتابة واحدة عبر الحارس، بلا GITHUB_BRANCH ولا افتراضيات", () => {
  assert.ok(/assertEditWriteAllowed\(/.test(src));
  assert.ok(!/GITHUB_BRANCH/.test(src)); assert.ok(!/process\.env\.GITHUB_(OWNER|REPO)\s*\|\|/.test(src));
  assert.equal((src.match(/writeAuthorized:\s*true/g) || []).length, 1);
  assert.equal((src.match(/method:\s*\n?\s*"(PUT|POST|PATCH|DELETE)"/g) || []).length, 1);
});

/* ---------- 6) جرد شامل: كل ملف يلمس GitHub أو توكنه معروف ومحروس ---------- */
function filesTouchingGithub() {
  const hits = [];
  for (const d of ["app", "lib", "components", "scripts"]) {
    const root = new URL("../../" + d, import.meta.url).pathname;
    const walk = (dir) => { for (const n of readdirSync(dir)) { const f = path.join(dir, n); if (statSync(f).isDirectory()) walk(f); else if (/\.(m?js|jsx|ts|tsx|cjs|json|ya?ml|sh)$/.test(n)) { const t = readFileSync(f, "utf8"); if (/api\.github\.com|GITHUB_TOKEN|octokit|createOrUpdateFileContents|git\/(refs|commits|trees)\b/i.test(t)) hits.push(d + "/" + path.relative(root, f)); } } };
    walk(root);
  }
  return hits.sort();
}
test("جرد: الملفات التي تلمس GitHub/التوكن هي المعروفة فقط (ملف جديد يكسر الاختبار)", () => {
  assert.deepEqual(filesTouchingGithub(), [
    "app/api/admin/ai-employee/bind-write/route.js", "app/api/admin/ai-employee/execute/route.js", "app/api/admin/ai-employee/rollback/route.js",
    "lib/ai-employee/brain.js", "lib/ai-employee/github-write-guard.js",
  ]);
  const brain = readFileSync(new URL("../../lib/ai-employee/brain.js", import.meta.url), "utf8");
  assert.ok(!/api\.github\.com/.test(brain), "brain.js يذكر التوكن للتنقيح فقط، بلا اتصال");
});

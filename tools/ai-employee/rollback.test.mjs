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

/* ---------- عالم الاختبار ---------- */
const Z = (globalThis.__zt = { user: { id: "u1" }, db: null, service: null, github: null, calls: [] });
const OWNER = "suqaiapp-creator", REPO = "suq-ai";
const b64 = (s) => Buffer.from(s, "utf8").toString("base64");

function freshWorld(over = {}) {
  const newContent = "new content\n", oldContent = "old content\n";
  Z.db = {
    profiles: [{ id: "u1", is_super_admin: true, account_status: "active" }],
    ai_employee_commands: [
      { id: "rb1", command_type: "rollback", status: "running", approval_status: "approved", requires_approval: true, ai_employee_id: "e1",
        input_data: { mode: "rollback", target_command_id: "t1", path: "docs/guide.md", approved_operation: "rollback", approved_repo: "suqaiapp-creator/suq-ai", approved_branch: "walm-rollback", approved_path: "docs/guide.md", approved_target_command_id: "t1", approved_restore_operation: "restore_file", approved_base_sha: gitBlobSha(newContent), approved_restored_sha256: sha256Hex(oldContent) }, execution_log: [] },
      { id: "t1", command_type: "edit_files", status: "completed", ai_employee_id: "e1", execution_log: [],
        output_data: { new_sha: gitBlobSha(newContent), rollback: { available: true, path: "docs/guide.md", branch: "walm-rollback", previous_exists: true, previous_content: oldContent, previous_sha: gitBlobSha(oldContent) } } },
    ],
  };
  Z.github = { defaultBranch: "main", branches: new Set(["main", "walm-rollback"]), files: new Map([["walm-rollback:docs/guide.md", newContent], ["main:docs/guide.md", newContent]]), writes: [] };
  Z.calls = [];
  const row = (id) => Z.db.ai_employee_commands.find((r) => r.id === id);
  const tbl = (name) => ({
    select() {
      const q = { f: {} };
      q.eq = (c, v) => { q.f[c] = v; return q; };
      q.single = async () => {
        const rows = (Z.db[name] || []).filter((r) => Object.entries(q.f).every(([k, v]) => r[k] === v));
        return rows.length ? { data: { ...rows[0] }, error: null } : { data: null, error: { message: "not found" } };
      };
      return q;
    },
    update(obj) {
      return { eq(c, v) { for (const r of Z.db[name] || []) if (r[c] === v) Object.assign(r, obj); return Promise.resolve({ error: null }); } };
    },
  });
  Z.service = {
    from: tbl,
    async rpc(name, a) {
      const r = row(a.p_command_id);
      if (name === "claim_ai_employee_execution") {
        if (r && r.status === "running" && !r.execution_token) { Object.assign(r, { execution_token: a.p_execution_token, execution_locked_by: a.p_user_id, execution_locked_at: "now" }); return { data: true, error: null }; }
        return { data: false, error: null };
      }
      if (name === "complete_ai_employee_command_secure") { r.status = "completed"; return { data: { success: true }, error: null }; }
      if (name === "fail_ai_employee_command_secure") { r.status = "failed"; r.error_message = a.p_error_message; return { data: { success: true }, error: null }; }
      return { data: null, error: { message: "unknown rpc " + name } };
    },
  };
  Object.assign(Z.github, over);
}

/* fetch وهمي: لا شبكة حقيقية إطلاقاً. أي مضيف غير api.github.com يُفشل الاختبار. */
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
      return c === undefined ? res(404, { message: "Not Found" }) : res(200, { content: b64(c), sha: gitBlobSha(c) });
    }
    const body = JSON.parse(opts.body);
    Z.github.writes.push({ method, path: p, branch: body.branch, sha: body.sha });
    const cur = Z.github.files.get(`${body.branch}:${p}`);
    if (cur === undefined || gitBlobSha(cur) !== body.sha) return res(409, { message: "sha mismatch" });
    if (method === "PUT") Z.github.files.set(`${body.branch}:${p}`, Buffer.from(body.content, "base64").toString("utf8"));
    else Z.github.files.delete(`${body.branch}:${p}`);
    return res(200, { commit: { sha: "c".repeat(40) }, content: { sha: "d".repeat(40) } });
  }
  return res(404, { message: "Not Found" });
};
for (const k of ["error", "info", "warn", "log"]) console[k] = () => {};

const ENV_KEYS = ["VERCEL_ENV", "ZAHLA_ALLOW_GITHUB_WRITES", "ZAHLA_GITHUB_WRITE_BRANCHES", "GITHUB_OWNER", "GITHUB_REPO", "GITHUB_BRANCH"];
function prodEnv(over = {}) {
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, { VERCEL_ENV: "production", ZAHLA_ALLOW_GITHUB_WRITES: "1", ZAHLA_GITHUB_WRITE_BRANCHES: "walm-rollback", GITHUB_OWNER: OWNER, GITHUB_REPO: REPO, GITHUB_BRANCH: "walm-rollback" }, over);
  for (const [k, v] of Object.entries(over)) if (v === undefined) delete process.env[k];
}
const { POST } = await import("../../app/api/admin/ai-employee/rollback/route.js");
const call = async (body = { command_id: "rb1" }) => POST({ json: async () => body });
const rb = () => Z.db.ai_employee_commands.find((r) => r.id === "rb1");
const logEvents = () => (rb().execution_log || []).map((l) => l.event);
const allText = (res) => JSON.stringify({ res, db: Z.db, calls: Z.calls.map((c) => ({ ...c, auth: undefined })) });

async function expectBlockedNoNetwork(label, env) {
  freshWorld(); prodEnv(env);
  const res = await call();
  assert.equal(res.status, 403, label + ": " + JSON.stringify(res.data));
  assert.equal(Z.calls.length, 0, label + ": لا طلبات GitHub");
  assert.equal(Z.github.writes.length, 0);
  assert.equal(rb().status, "failed", label + ": الأمر أُنهي failed (لا يبقى running ولا يُعاد استخدام اعتماده)");
  assert.ok(logEvents().includes("github_write_blocked"), label + ": سُجّلت المحاولة");
  assert.ok(!allText(res).includes(TOKEN));
  return res;
}

/* ---------- 1) الحجب على مستوى البيئة (بعد القفل وقبل أي اتصال؛ ينتهي failed) ---------- */
test("Preview محجوب نهائياً حتى مع كل الأعلام", async () => { assert.equal((await expectBlockedNoNetwork("preview", { VERCEL_ENV: "preview" })).data.code, "env_not_production"); });
test("Development ومحلي (VERCEL_ENV غير معرّف) محجوبان", async () => {
  await expectBlockedNoNetwork("dev", { VERCEL_ENV: "development" });
  assert.equal((await expectBlockedNoNetwork("unset", { VERCEL_ENV: undefined })).data.code, "env_not_production");
});
test("Production بلا علم التفعيل محجوب (Production ليس تفويضاً)", async () => { assert.equal((await expectBlockedNoNetwork("noflag", { ZAHLA_ALLOW_GITHUB_WRITES: undefined })).data.code, "writes_disabled"); });
test("علم بقيمة غير '1' محجوب", async () => { await expectBlockedNoNetwork("flag0", { ZAHLA_ALLOW_GITHUB_WRITES: "true" }); });
test("لا فرع افتراضي: GITHUB_BRANCH غائب = حجب (لا main)", async () => { assert.equal((await expectBlockedNoNetwork("nobranch", { GITHUB_BRANCH: undefined })).data.code, "branch_invalid"); });
test("main وmaster ممنوعان حتى من Production مع كل الأعلام", async () => {
  assert.equal((await expectBlockedNoNetwork("main", { GITHUB_BRANCH: "main", ZAHLA_GITHUB_WRITE_BRANCHES: "main,walm-rollback" })).data.code, "branch_forbidden");
  await expectBlockedNoNetwork("MAIN", { GITHUB_BRANCH: "MAIN", ZAHLA_GITHUB_WRITE_BRANCHES: "MAIN" });
  await expectBlockedNoNetwork("master", { GITHUB_BRANCH: "master", ZAHLA_GITHUB_WRITE_BRANCHES: "master" });
});
test("فرع خارج قائمة السماح محجوب", async () => { assert.equal((await expectBlockedNoNetwork("allowlist", { GITHUB_BRANCH: "other" })).data.code, "branch_not_allowlisted"); });
test("لا قيم افتراضية للمستودع: غياب OWNER/REPO أو اختلافهما محجوب", async () => {
  assert.equal((await expectBlockedNoNetwork("norepo", { GITHUB_REPO: undefined })).data.code, "repo_not_set");
  assert.equal((await expectBlockedNoNetwork("otherrepo", { GITHUB_REPO: "other-repo" })).data.code, "repo_mismatch");
  assert.equal((await expectBlockedNoNetwork("otherowner", { GITHUB_OWNER: "evil" })).data.code, "repo_mismatch");
});
test("اسم فرع مريب مرفوض (..، refs/، .lock)", async () => {
  for (const b of ["a..b", "refs/heads/x", "x.lock", "-x", "x/"]) await expectBlockedNoNetwork("bad:" + b, { GITHUB_BRANCH: b, ZAHLA_GITHUB_WRITE_BRANCHES: b });
});

/* ---------- 2) الاعتماد والربط والقفل ---------- */
test("الاعتماد إلزامي دائماً حتى لو requires_approval=false", async () => {
  freshWorld(); prodEnv(); Object.assign(rb(), { requires_approval: false, approval_status: "pending" });
  const res = await call(); assert.equal(res.status, 403); assert.equal(Z.calls.length, 0); assert.equal(rb().execution_token, undefined);
});
test("approval_status فارغ = رفض", async () => { freshWorld(); prodEnv(); rb().approval_status = null; assert.equal((await call()).status, 403); assert.equal(Z.calls.length, 0); });
test("الأمر المستهدف في الطلب لا يتجاوز المعتمد (target override)", async () => {
  freshWorld(); prodEnv(); const res = await call({ command_id: "rb1", target_command_id: "other" });
  assert.equal(res.status, 403); assert.equal(Z.calls.length, 0); assert.equal(rb().status, "failed");
});
test("أمر معتمد بلا target_command_id مخزّن = رفض", async () => {
  freshWorld(); prodEnv(); delete rb().input_data.target_command_id;
  const res = await call({ command_id: "rb1", target_command_id: "t1" }); assert.equal(res.status, 403); assert.equal(Z.calls.length, 0); assert.equal(rb().status, "failed");
});
test("ربط الملف: أمر معتمد بلا path أو بمسار مختلف عن snapshot = فشل بلا كتابة", async () => {
  for (const mut of [(r) => delete r.input_data.path, (r) => (r.input_data.path = "docs/other.md"), (r) => (r.input_data.mode = "edit")]) {
    freshWorld(); prodEnv(); mut(rb()); const res = await call();
    assert.equal(res.status, 403, JSON.stringify(res.data)); assert.equal(Z.github.writes.length, 0);
    assert.equal(rb().status, "failed"); assert.ok(!Z.calls.some((c) => c.method !== "GET"));
  }
});
test("منع إعادة استخدام الموافقة: التنفيذ الثاني لنفس الأمر لا يكتب", async () => {
  freshWorld(); prodEnv(); const a = await call(); assert.equal(a.status, 200, JSON.stringify(a.data)); assert.equal(Z.github.writes.length, 1);
  const b = await call(); assert.notEqual(b.status, 200); assert.equal(Z.github.writes.length, 1);
});
test("تنفيذان متزامنان: واحد فقط يكتب (قفل التنفيذ)", async () => {
  freshWorld(); prodEnv(); const [a, b] = await Promise.all([call(), call()]);
  assert.equal(Z.github.writes.length, 1); assert.equal([a.status, b.status].filter((s) => s === 200).length, 1);
});

/* ---------- 3) قائمة سماح المسارات ---------- */
const snap = (p) => { const r = Z.db.ai_employee_commands; r[0].input_data.path = p; r[0].input_data.approved_path = p; r[1].output_data.rollback.path = p; };
test("مسارات ممنوعة/خارج السماح: لا كتابة ولا طلب GitHub", async () => {
  const bad = ["package.json", "PACKAGE.JSON", "app/api/admin/x.js", "app/api/admin/ai-employee/rollback/route.js", "lib/security/paid-providers.js", "lib/ai-employee/github-write-guard.js",
    "lib/ai-employee/github-write-guard.JS", ".env", ".env.local", "next.config.js", "vercel.json", ".github/workflows/a.yml", "supabase/migrations/a.sql", "scripts/a.mjs", "docs/../package.json",
    "docs/%2e%2e/package.json", "/docs/a.md", "docs//a.md", "docs\\a.md", "docs/a.md ", "docs/a.exe", "other/a.js", "docs/a.json", "middleware.js", "app/middleware.js", "docs/.env.md", "lib/utils.js", "app/page.js", "app/admin/page.js", "app/points/page.js", "components/PaidGate.js", "components/useCaps.js", "components/AuthShell.js", "app/policies/page.js", "docs/a.js", "lib/products/flow.js", "lib/ai-employee/brain.js"];
  for (const p of bad) {
    freshWorld(); prodEnv(); snap(p); const res = await call();
    assert.ok([400, 403, 500].includes(res.status) && res.data.success === false, p + ": " + JSON.stringify(res.data));
    assert.equal(Z.github.writes.length, 0, p); assert.equal(Z.calls.length, 0, p + ": لا اتصال قبل التحقق من المسار");
  }
});
test("مسارات داخل قائمة السماح الضيّقة تمر (docs/*.md، components/، app/marketing/)", async () => {
  for (const p of ["docs/guide.md", "components/Button.js", "app/marketing/hero.js"]) {
    freshWorld(); prodEnv(); snap(p);
    Z.github.files.set(`walm-rollback:${p}`, "new content\n");
    const res = await call(); assert.equal(res.status, 200, p + JSON.stringify(res.data));
  }
});

/* ---------- 4) المستودع والفرع من المصدر + SHA ---------- */
test("الفرع = الفرع الافتراضي للمستودع على GitHub => حجب (حتى لو ليس main)", async () => {
  freshWorld({ defaultBranch: "walm-rollback" }); prodEnv(); const res = await call();
  assert.equal(res.status, 403); assert.equal(Z.github.writes.length, 0); assert.equal(rb().status, "failed");
});
test("فرع غير موجود: لا إنشاء ولا كتابة", async () => {
  freshWorld(); Z.github.branches.delete("walm-rollback"); prodEnv(); const res = await call();
  assert.notEqual(res.status, 200); assert.equal(Z.github.writes.length, 0); assert.ok(!Z.calls.some((c) => c.method !== "GET"));
});
test("SHA الحالي تغيّر بعد الأمر الأصلي: لا تراجع فوق تعديل أحدث", async () => {
  freshWorld(); Z.github.files.set("walm-rollback:docs/guide.md", "someone edited later\n"); prodEnv();
  const res = await call(); assert.notEqual(res.status, 200); assert.equal(Z.github.writes.length, 0); assert.equal(rb().status, "failed");
});
test("بلا new_sha ولا new_content: لا كتابة (لا يمكن إثبات عدم التغيير)", async () => {
  freshWorld(); delete Z.db.ai_employee_commands[1].output_data.new_sha; prodEnv(); const res = await call();
  assert.notEqual(res.status, 200); assert.equal(Z.github.writes.length, 0);
});
test("بلا new_sha لكن مع new_content مطابق: يُشتق SHA (git blob) وتمر", async () => {
  freshWorld(); delete Z.db.ai_employee_commands[1].output_data.new_sha; Z.db.ai_employee_commands[1].output_data.rollback.new_content = "new content\n"; prodEnv();
  assert.equal((await call()).status, 200);
});

/* ---------- 4-ب) استمرارية الفرع وسلامة الـ snapshot ---------- */
const snapOf = () => Z.db.ai_employee_commands[1].output_data.rollback;
test("فرع الأمر الأصلي يختلف عن فرع الكتابة => لا تراجع (لا طلبات كتابة)", async () => {
  freshWorld(); prodEnv(); snapOf().branch = "other-branch"; const res = await call();
  assert.equal(res.status, 403); assert.equal(res.data.code, "branch_continuity"); assert.equal(Z.github.writes.length, 0); assert.equal(rb().status, "failed");
});
test("أمر أصلي قديم كُتب على main => لا تراجع", async () => {
  freshWorld(); prodEnv(); snapOf().branch = "main"; const res = await call();
  assert.equal(res.status, 403); assert.equal(Z.github.writes.length, 0);
});
test("snapshot بلا فرع مسجّل => لا تراجع (فرع مجهول)", async () => {
  freshWorld(); prodEnv(); delete snapOf().branch; const res = await call();
  assert.equal(res.status, 403); assert.equal(res.data.code, "branch_unknown"); assert.equal(Z.github.writes.length, 0);
});
test("الفرع يؤخذ من output_data.branch إن غاب من snapshot", async () => {
  freshWorld(); prodEnv(); delete snapOf().branch; Z.db.ai_employee_commands[1].output_data.branch = "walm-rollback";
  assert.equal((await call()).status, 200);
});
test("snapshot معدَّل (المحتوى لا يطابق previous_sha) أو بلا previous_sha => لا كتابة", async () => {
  freshWorld(); prodEnv(); snapOf().previous_content = "tampered\n"; let res = await call();
  assert.equal(res.status, 403); assert.equal(res.data.code, "snapshot_tampered"); assert.equal(Z.github.writes.length, 0);
  freshWorld(); prodEnv(); delete snapOf().previous_sha; res = await call();
  assert.equal(res.status, 403); assert.equal(res.data.code, "snapshot_unbound"); assert.equal(Z.github.writes.length, 0);
});
test("بعد الحجب لا يمكن إعادة استخدام الاعتماد: التنفيذ الثاني بعد تصحيح الإعداد لا يكتب", async () => {
  freshWorld(); prodEnv({ VERCEL_ENV: "preview" }); assert.equal((await call()).status, 403); assert.equal(rb().status, "failed");
  prodEnv(); const again = await call(); assert.notEqual(again.status, 200); assert.equal(Z.github.writes.length, 0);
});

/* ---------- 5) المسار السعيد (Mock فقط) + التدقيق ---------- */
test("مسار سعيد: PUT واحد على الفرع المسموح فقط، بـ SHA الحالي، دون main", async () => {
  freshWorld(); prodEnv(); const res = await call();
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.deepEqual(Z.github.writes.map((w) => [w.method, w.path, w.branch, w.sha]), [["PUT", "docs/guide.md", "walm-rollback", gitBlobSha("new content\n")]]);
  assert.equal(Z.github.files.get("main:docs/guide.md"), "new content\n", "main لم يُمَسّ");
  assert.equal(Z.github.files.get("walm-rollback:docs/guide.md"), "old content\n");
  assert.ok(Z.calls.every((c) => c.url.startsWith(`https://api.github.com/repos/${OWNER}/${REPO}`)));
  assert.ok(Z.calls.every((c) => c.redirect === "error"));
  assert.ok(logEvents().includes("github_write_allowed"));
});
test("حذف ملف أنشأه الأمر الأصلي (previous_exists=false): DELETE واحد فقط", async () => {
  freshWorld(); prodEnv(); Z.db.ai_employee_commands[1].output_data.rollback.previous_exists = false; delete Z.db.ai_employee_commands[1].output_data.rollback.previous_content;
  Object.assign(Z.db.ai_employee_commands[0].input_data, { approved_restore_operation: "delete_file", approved_restored_sha256: "deleted" });
  const res = await call(); assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.deepEqual(Z.github.writes.map((w) => [w.method, w.path, w.branch]), [["DELETE", "docs/guide.md", "walm-rollback"]]);
});
test("سجل التدقيق يخلو من الأسرار (التوكن/المفاتيح) في المسموح والمحجوب", async () => {
  freshWorld(); prodEnv(); const ok = await call(); assert.ok(!allText(ok).includes(TOKEN)); assert.ok(!allText(ok).includes("svc-fake-key"));
  freshWorld(); prodEnv({ VERCEL_ENV: "preview" }); const bad = await call(); assert.ok(!allText(bad).includes(TOKEN));
  const entry = rb().execution_log.find((l) => l.event === "github_write_blocked");
  assert.deepEqual(Object.keys(entry.data).sort(), ["branch", "current_sha", "decision", "operation", "path", "reason_code", "repo", "target_command_id", "vercel_env"]);
});
test("التوكن يُرسل فقط إلى api.github.com للمستودع المثبّت", async () => {
  freshWorld(); prodEnv(); await call(); assert.ok(Z.calls.length > 0);
  assert.ok(Z.calls.every((c) => c.auth === `Bearer ${TOKEN}` && c.url.startsWith(`https://api.github.com/repos/${OWNER}/${REPO}`)));
});

/* ---------- 6) فحوص ثابتة على الكود ---------- */
const src = readFileSync(new URL("../../app/api/admin/ai-employee/rollback/route.js", import.meta.url), "utf8");
test("ثابت: لا GITHUB_BRANCH ولا قيمة افتراضية main/المستودع في مسار الكتابة", () => {
  assert.ok(!/GITHUB_BRANCH/.test(src)); assert.ok(!/\|\|\s*["']main["']/.test(src)); assert.ok(!/process\.env\.GITHUB_(OWNER|REPO)\s*\|\|/.test(src));
});
test("ثابت: writeApproved: true يظهر مرتين فقط (PUT وDELETE) وكلاهما بعد authorizeWrite", () => {
  assert.equal((src.match(/writeApproved:\s*true/g) || []).length, 2);
  assert.equal((src.match(/authorizeWrite\(/g) || []).length, 3);
});
function githubWriteFiles() {
  const roots = ["app", "lib", "components"].map((d) => new URL("../../" + d, import.meta.url).pathname);
  const hits = [];
  const walk = (d) => { for (const n of readdirSync(d)) { const f = path.join(d, n); const st = statSync(f); if (st.isDirectory()) walk(f); else if (/\.(js|mjs|jsx|ts|tsx)$/.test(n)) { const t = readFileSync(f, "utf8"); if (/api\.github\.com/.test(t) && /method:\s*["'](PUT|POST|PATCH|DELETE)["']/.test(t)) hits.push(f.replace(/.*\/(app|lib|components)\//, "$1/")); } } };
  roots.forEach(walk);
  return hits.sort();
}
test("ثابت: مسارات كتابة GitHub المعروفة (الجرد الكامل بما فيها method متعدد الأسطر)", () => {
  /* إن ظهر ملف جديد هنا يفشل الاختبار: لا مسار كتابة جديداً بدون مراجعة */
  assert.deepEqual(githubWriteFiles(), ["app/api/admin/ai-employee/execute/route.js", "app/api/admin/ai-employee/rollback/route.js"]);
});
test("ثابت: rollback محمي بالحارس", () => {
  assert.ok(/github-write-guard/.test(src) && /authorizeWrite\(/.test(src));
});
test("ثابت: execute يمرّر الكتابة عبر الحارس ولا يثبّت main للكتابة", () => {
  const ex = readFileSync(new URL("../../app/api/admin/ai-employee/execute/route.js", import.meta.url), "utf8");
  assert.ok(/github-write-guard/.test(ex) && /assertEditWriteAllowed\(/.test(ex));
  assert.ok(!/GITHUB_BRANCH/.test(ex), "لا ثابت فرع قابل للكتابة");
  assert.equal((ex.match(/writeAuthorized:\s*true/g) || []).length, 1, "نقطة كتابة واحدة فقط");
  assert.equal((ex.match(/method:\s*\n?\s*"PUT"/g) || []).length, 1);
  assert.ok(!/process\.env\.GITHUB_(OWNER|REPO)\s*\|\|/.test(ex));
});

test("Rollback: اعتماد بلا سياق كامل أو بسياق مختلف = رفض بلا كتابة", async () => {
  for (const [k, v] of [["approved_repo", "x/y"], ["approved_branch", "other"], ["approved_base_sha", "a".repeat(40)], ["approved_restored_sha256", "0".repeat(64)], ["approved_target_command_id", "zzz"], ["approved_restore_operation", "delete_file"], ["approved_path", "docs/other.md"], [k0 => k0, undefined]]) {
    if (typeof k === "function") continue;
    freshWorld(); prodEnv(); Z.db.ai_employee_commands[0].input_data[k] = v;
    const res = await call(); assert.ok([400, 403, 500].includes(res.status) && res.data.success === false, k + JSON.stringify(res.data));
    assert.equal(Z.github.writes.length, 0, k);
  }
  for (const k of ["approved_repo", "approved_branch", "approved_base_sha", "approved_restored_sha256", "approved_target_command_id", "approved_restore_operation", "approved_operation"]) {
    freshWorld(); prodEnv(); delete Z.db.ai_employee_commands[0].input_data[k];
    const res = await call(); assert.equal(res.data.success, false, k); assert.equal(Z.github.writes.length, 0, k);
  }
});

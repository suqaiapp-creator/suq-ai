import test from "node:test";
import assert from "node:assert/strict";
import {
  gitBlobSha, normalizeWritePath, assertPathAllowed, evaluateEnvironmentPolicy, assertShaPrecondition,
  assertApprovalBinding, assertRollbackContextBinding, verifyRepoAndBranch, auditFields, GuardError, validateBranchName,
} from "../../lib/ai-employee/github-write-guard.js";

const ok = (env = {}) => ({ VERCEL_ENV: "production", ZAHLA_ALLOW_GITHUB_WRITES: "1", ZAHLA_GITHUB_WRITE_BRANCHES: "walm", GITHUB_OWNER: "suqaiapp-creator", GITHUB_REPO: "suq-ai", GITHUB_BRANCH: "walm", GITHUB_TOKEN: "x", ...env });
const code = (fn) => { try { fn(); } catch (e) { return e instanceof GuardError ? e.code : "other:" + e.message; } return null; };

test("git blob sha يطابق git hash-object (hello\\n)", () => { assert.equal(gitBlobSha("hello\n"), "ce013625030ba8dba906f756967f9e9ca394464a"); assert.equal(gitBlobSha(""), "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391"); });
test("سياسة البيئة: الحالة المسموحة الوحيدة", () => { const p = evaluateEnvironmentPolicy(ok()); assert.equal(p.allowed, true); assert.equal(p.branch, "walm"); });
test("سياسة البيئة: كل شرط ناقص يحجب", () => {
  const cases = { VERCEL_ENV: "preview", ZAHLA_ALLOW_GITHUB_WRITES: "0", GITHUB_TOKEN: "", GITHUB_OWNER: "", GITHUB_REPO: "x", GITHUB_BRANCH: "main", ZAHLA_GITHUB_WRITE_BRANCHES: "other" };
  for (const [k, v] of Object.entries(cases)) assert.equal(evaluateEnvironmentPolicy(ok({ [k]: v })).allowed, false, k);
  assert.equal(evaluateEnvironmentPolicy({}).allowed, false);
});
test("main لا يُسمح به حتى لو أُدرج في القائمة وبأي حالة أحرف", () => {
  for (const b of ["main", "Main", "MASTER"]) assert.equal(evaluateEnvironmentPolicy(ok({ GITHUB_BRANCH: b, ZAHLA_GITHUB_WRITE_BRANCHES: b })).code, "branch_forbidden");
});
test("اسم الفرع", () => { for (const b of ["a..b", "refs/x", "x.lock", "", "-x", "x//y", "x/", "a b"]) assert.throws(() => validateBranchName(b)); assert.equal(validateBranchName("walm/rollback-1"), "walm/rollback-1"); });
test("تطبيع المسار يرفض أشكال التحايل", () => {
  for (const p of ["", " a.md", "a.md ", "/a", "a//b", "a/./b", "a/../b", "a\\b", "a%2eb", "a\u0000b", "a\u202eb", "docs/ａ.md", "docs/a.md.", "docs/e\u0301.md"]) assert.equal(code(() => normalizeWritePath(p)), "path_invalid", JSON.stringify(p));
  assert.equal(normalizeWritePath("app/products/[id]/page.js"), "app/products/[id]/page.js");
});
test("قائمة السماح: يطابق جذراً وامتداداً، والمنع يتقدّم", () => {
  for (const p of ["docs/a.md", "components/x/y.jsx", "components/a.css", "app/marketing/hero.js"]) assert.equal(assertPathAllowed(p), p);
  for (const p of ["README.md", "public/a.js", "app/api/products/create/route.js", "lib/supabase/client.js", "lib/security/safe-url.js", "docs/package.json", "components/next.config.js", "lib/AI-employee/github-write-guard.js", "docs/a.sql", "tools/x.js", "app/page.js", "lib/a.mjs", "app/globals.css", "lib/utils.js", "docs/a.js", "app/admin/page.js", "app/points/x.js", "components/PaidGate.js", "components/useCaps.js", "app/policies/p.js", "lib/ai-employee/brain.js", "lib/ai-usage.js", "lib/points-labels.js", "app/marketing/admin/x.js", "app/marketing/auth.js", "components/ProviderPicker.js"]) assert.notEqual(code(() => assertPathAllowed(p)), null, p);
});
test("SHA: يشترط وجود الملف والـ SHA المتوقع ومطابقته", () => {
  const cf = (c) => ({ exists: true, sha: gitBlobSha(c), content: c });
  assert.equal(assertShaPrecondition({ currentFile: cf("a"), expectedSha: gitBlobSha("a"), operation: "restore_file" }), true);
  assert.equal(code(() => assertShaPrecondition({ currentFile: cf("a"), expectedSha: gitBlobSha("b"), operation: "restore_file" })), "sha_mismatch");
  assert.equal(code(() => assertShaPrecondition({ currentFile: cf("a"), operation: "restore_file" })), "sha_expected_missing");
  assert.equal(code(() => assertShaPrecondition({ currentFile: { exists: false }, expectedSha: gitBlobSha("a"), operation: "delete_file" })), "sha_missing");
  assert.equal(code(() => assertShaPrecondition({ currentFile: { exists: true, sha: "abc", content: "a" }, expectedSha: "abc", operation: "restore_file" })), "sha_missing");
  assert.equal(code(() => assertShaPrecondition({ currentFile: { exists: true, sha: gitBlobSha("zzz"), content: "a" }, expectedSha: gitBlobSha("zzz"), operation: "restore_file" })), "sha_inconsistent");
  assert.equal(code(() => assertShaPrecondition({ currentFile: cf("a"), expectedContent: "a", operation: "weird" })), "operation_invalid");
});
test("ربط الاعتماد", () => {
  const rc = (o = {}) => ({ approval_status: "approved", input_data: { mode: "rollback", target_command_id: "t", path: "docs/a.md" }, ...o });
  assert.equal(assertApprovalBinding({ rollbackCommand: rc(), targetCommandId: "t", snapshotPath: "docs/a.md", operation: "restore_file" }), true);
  const bad = [[rc({ approval_status: "pending" }), "t", "docs/a.md"], [rc(), "x", "docs/a.md"], [rc(), "t", "docs/b.md"], [rc({ input_data: { mode: "edit", target_command_id: "t", path: "docs/a.md" } }), "t", "docs/a.md"], [rc({ input_data: { mode: "rollback", target_command_id: "t" } }), "t", "docs/a.md"]];
  for (const [r, t, p] of bad) assert.throws(() => assertApprovalBinding({ rollbackCommand: r, targetCommandId: t, snapshotPath: p, operation: "restore_file" }), GuardError);
});
test("التحقق من المستودع والفرع من المصدر", async () => {
  const mk = (repo, def, br) => async (url) => { if (/\/branches\//.test(url)) { if (!br) throw new Error("Not Found"); return br; } return repo; };
  const good = { full_name: "SuqAiApp-Creator/Suq-AI", default_branch: "main" };
  assert.equal((await verifyRepoAndBranch({ fetchJson: mk(good, "main", { name: "walm", protected: false }), branch: "walm" })).default_branch, "main");
  await assert.rejects(verifyRepoAndBranch({ fetchJson: mk({ full_name: "evil/x", default_branch: "main" }, 0, { name: "walm" }), branch: "walm" }), (e) => e.code === "repo_unverified");
  await assert.rejects(verifyRepoAndBranch({ fetchJson: mk({ ...good, default_branch: "walm" }, 0, { name: "walm" }), branch: "walm" }), (e) => e.code === "branch_forbidden");
  await assert.rejects(verifyRepoAndBranch({ fetchJson: mk(good, 0, { name: "other" }), branch: "walm" }), (e) => e.code === "branch_missing");
});
test("حقول التدقيق قائمة بيضاء وتُقصّ ولا تحمل أسراراً", () => {
  const f = auditFields({ decision: "blocked", code: "x", path: "a".repeat(999), operation: "restore_file", branch: "b", vercelEnv: "preview", targetCommandId: "t", currentSha: "zz", token: "SECRET", content: "SECRET" });
  assert.ok(!JSON.stringify(f).includes("SECRET")); assert.equal(f.path.length, 300); assert.equal(f.current_sha, null); assert.equal(f.decision, "blocked");
});

import { assertBranchContinuity, assertSnapshotIntegrity, assertEditBinding, assertEditWriteAllowed, sha256Hex } from "../../lib/ai-employee/github-write-guard.js";
test("sha256Hex بصمة معروفة", () => { assert.equal(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"); });
test("استمرارية الفرع: يجب التطابق ولا يُقبل فرع مجهول", () => {
  assert.equal(assertBranchContinuity({ originalBranch: "w", writeBranch: "w" }), true);
  for (const [o, w, c] of [[undefined, "w", "branch_unknown"], ["", "w", "branch_unknown"], ["main", "w", "branch_continuity"], ["w", "x", "branch_continuity"], ["w", undefined, "branch_continuity"]]) assert.equal(code(() => assertBranchContinuity({ originalBranch: o, writeBranch: w })), c);
});
test("سلامة الـ snapshot", () => {
  assert.equal(assertSnapshotIntegrity({ previousExists: true, previousContent: "a", previousSha: gitBlobSha("a") }), true);
  assert.equal(assertSnapshotIntegrity({ previousExists: false }), true);
  assert.equal(code(() => assertSnapshotIntegrity({ previousExists: true, previousContent: "b", previousSha: gitBlobSha("a") })), "snapshot_tampered");
  assert.equal(code(() => assertSnapshotIntegrity({ previousExists: true, previousContent: "a" })), "snapshot_unbound");
});
test("ربط التعديل المعتمد: كل الحقول إلزامية وتطابق", () => {
  const ok = { approved_operation: "edit_file", approved_path: "docs/a.md", approved_repo: "suqaiapp-creator/suq-ai", approved_branch: "w", approved_content_sha256: sha256Hex("n"), approved_base_sha: gitBlobSha("o") };
  const args = (i) => ({ inputData: i, path: "docs/a.md", branch: "w", content: "n", baseSha: gitBlobSha("o") });
  assert.equal(assertEditBinding(args(ok)), true);
  for (const k of Object.keys(ok)) { const i = { ...ok }; delete i[k]; assert.equal(code(() => assertEditBinding(args(i))), "approval_not_bound", k); }
  assert.equal(code(() => assertEditBinding({ ...args(ok), content: "x" })), "approval_binding_content");
  assert.equal(code(() => assertEditBinding({ ...args(ok), branch: "z" })), "approval_binding_branch");
  assert.equal(code(() => assertEditBinding({ ...args({ ...ok, approved_repo: "other/repo" }) })), "approval_binding_repo");
  assert.equal(code(() => assertEditBinding({ ...args(ok), path: "docs/b.md" })), "approval_binding_path");
  assert.equal(code(() => assertEditBinding({ ...args(ok), baseSha: gitBlobSha("p") })), "approval_binding_base");
  assert.equal(code(() => assertEditBinding({ ...args({ ...ok, approved_operation: "delete_file" }) })), "approval_binding_operation");
  assert.equal(code(() => assertEditBinding({ ...args(ok), inputData: null })), "approval_not_bound");
});
test("assertEditWriteAllowed: يجمع البيئة والاعتماد والمسار والـ SHA", () => {
  const env = { VERCEL_ENV: "production", ZAHLA_ALLOW_GITHUB_WRITES: "1", GITHUB_TOKEN: "t", GITHUB_OWNER: "suqaiapp-creator", GITHUB_REPO: "suq-ai", GITHUB_BRANCH: "w", ZAHLA_GITHUB_WRITE_BRANCHES: "w" };
  const i = { approved_operation: "edit_file", approved_path: "docs/a.md", approved_repo: "suqaiapp-creator/suq-ai", approved_branch: "w", approved_content_sha256: sha256Hex("n"), approved_base_sha: gitBlobSha("o") };
  const a = { env, path: "docs/a.md", inputData: i, approvalStatus: "approved", currentFile: { sha: gitBlobSha("o"), content: "o" }, content: "n", branch: "w" };
  assert.ok(assertEditWriteAllowed(a));
  assert.equal(code(() => assertEditWriteAllowed({ ...a, env: { ...env, VERCEL_ENV: "preview" } })), "env_not_production");
  assert.equal(code(() => assertEditWriteAllowed({ ...a, branch: "x" })), "branch_mismatch");
  assert.equal(code(() => assertEditWriteAllowed({ ...a, approvalStatus: "pending" })), "approval_required");
  assert.equal(code(() => assertEditWriteAllowed({ ...a, path: "app/admin/a.js" })), "path_denied");
  assert.equal(code(() => assertEditWriteAllowed({ ...a, currentFile: { sha: "bad" } })), "sha_missing");
  assert.equal(code(() => assertEditWriteAllowed({ ...a, currentFile: { sha: gitBlobSha("o"), content: "zzz" } })), "sha_inconsistent");
});


test("ربط سياق Rollback: كل الحقول إلزامية وتطابق (مستودع/فرع/ملف/هدف/عملية/SHA/بصمة النسخة)", () => {
  const prev = "old\n";
  const ok = { approved_operation: "rollback", approved_repo: "suqaiapp-creator/suq-ai", approved_branch: "w", approved_path: "docs/a.md",
    approved_target_command_id: "t1", approved_restore_operation: "restore_file", approved_base_sha: gitBlobSha("cur"), approved_restored_sha256: sha256Hex(prev) };
  const a = (i, o = {}) => ({ inputData: i, path: "docs/a.md", branch: "w", targetCommandId: "t1", operation: "restore_file", currentSha: gitBlobSha("cur"), previousContent: prev, ...o });
  assert.equal(assertRollbackContextBinding(a(ok)), true);
  for (const k of Object.keys(ok)) { const i = { ...ok }; delete i[k]; assert.equal(code(() => assertRollbackContextBinding(a(i))), "approval_not_bound", k); }
  assert.equal(code(() => assertRollbackContextBinding(a({ ...ok, approved_repo: "x/y" }))), "approval_binding_repo");
  assert.equal(code(() => assertRollbackContextBinding(a(ok, { branch: "z" }))), "approval_binding_branch");
  assert.equal(code(() => assertRollbackContextBinding(a(ok, { path: "docs/b.md" }))), "approval_binding_path");
  assert.equal(code(() => assertRollbackContextBinding(a(ok, { targetCommandId: "t2" }))), "approval_binding_target");
  assert.equal(code(() => assertRollbackContextBinding(a(ok, { operation: "delete_file" }))), "approval_binding_operation");
  assert.equal(code(() => assertRollbackContextBinding(a(ok, { currentSha: gitBlobSha("other") }))), "approval_binding_base");
  assert.equal(code(() => assertRollbackContextBinding(a(ok, { previousContent: "tampered" }))), "approval_binding_restored");
  assert.equal(assertRollbackContextBinding(a({ ...ok, approved_restore_operation: "delete_file", approved_restored_sha256: "deleted" }, { operation: "delete_file", previousContent: null })), true);
});

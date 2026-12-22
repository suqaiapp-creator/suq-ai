/*
 * ZAHLA — حارس الكتابة المركزي على GitHub (B1-ج)
 *
 * المبدأ: الكتابة على GitHub ممنوعة افتراضياً في كل البيئات. لا يوجد أي علم يفتحها في Preview أو Development.
 * هذا الملف نقي (بلا شبكة ولا قراءة env عند الاستيراد) ليسهل اختباره. الشبكة تُحقن (fetchJson) في التحقق من المستودع.
 *
 * ممنوع تعديل هذا الملف عبر والم نفسه: هو ضمن قائمة المنع.
 */
import { createHash } from "node:crypto";

/* المستودع المسموح مثبّت في الكود (مصدر موثوق = كود المستودع المُراجَع). لا قيم افتراضية من env. */
export const PINNED_REPO = Object.freeze({ owner: "suqaiapp-creator", repo: "suq-ai" });

/* لا كتابة على هذه الفروع إطلاقاً (ولا على الفرع الافتراضي للمستودع)، حتى من Production. */
export const NEVER_WRITE_BRANCHES = Object.freeze(["main", "master"]);

/*
 * قائمة سماح صريحة وضيّقة (B1-ج، القرار النهائي): لا توسيع. كل جذر له امتدادات خاصة به.
 * lib/ وapp/ (عدا app/marketing/) خارج السماح كلياً: فيها الأمان والنقاط والمزودون ووالم والإدارة.
 */
export const ALLOWED_RULES = Object.freeze([
  Object.freeze({ root: "docs/", extensions: Object.freeze([".md"]) }),
  Object.freeze({ root: "components/", extensions: Object.freeze([".js", ".jsx", ".css"]) }),
  Object.freeze({ root: "app/marketing/", extensions: Object.freeze([".js", ".jsx", ".css"]) }),
]);
export const ALLOWED_ROOTS = Object.freeze(ALLOWED_RULES.map((r) => r.root));
export const ALLOWED_EXTENSIONS = Object.freeze([...new Set(ALLOWED_RULES.flatMap((r) => r.extensions))]);

/* منع بالكلمات الحساسة في أي جزء من المسار (فشل مغلق؛ الإيجابيات الكاذبة مقبولة). */
export const DENY_PATH_SUBSTRINGS = Object.freeze([
  "admin", "ai-employee", "ai_employee", "walm", "security", "supabase", "/api/", "points", "billing",
  "payment", "subscription", "provider", "paidgate", "usecaps", "authshell", "auth", "login", "register",
  "password", "permission", "role", "polic", "rls", "wallet", "credit", "secret", "token", "ai-usage", "capab",
]);

/* منع يتقدّم على السماح (يُطبَّق بلا حساسية لحالة الأحرف). */
export const DENY_PREFIXES = Object.freeze([
  "app/api/",
  "lib/security/",
  "lib/supabase/",
  "lib/ai-employee/github-write-guard",
  ".github/",
  ".git/",
  ".vercel/",
  "supabase/",
  "scripts/",
  "tools/",
  "node_modules/",
  "public/",
]);
export const DENY_BASENAME_PATTERNS = Object.freeze([
  /^\.env/i,
  /^package(-lock)?\.json$/i,
  /^(pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/i,
  /^next\.config\./i,
  /^vercel\.json$/i,
  /^middleware\./i,
  /^\.npmrc$/i,
  /^\.gitignore$/i,
  /^dockerfile$/i,
]);

export class GuardError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "GuardError";
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new GuardError(code, message);
};

const BRANCH_RE = /^[A-Za-z0-9][A-Za-z0-9._\/-]{0,99}$/;

export function validateBranchName(branch) {
  if (typeof branch !== "string" || !BRANCH_RE.test(branch)) fail("branch_invalid", "اسم الفرع غير صالح أو غير محدد.");
  if (branch.includes("..") || branch.includes("//") || branch.endsWith("/") || branch.endsWith(".lock") || branch.startsWith("refs/")) {
    fail("branch_invalid", "اسم الفرع غير صالح.");
  }
  return branch;
}

/*
 * المرحلة 1 (بيئة): تُقيَّم قبل حجز قفل التنفيذ وقبل أي اتصال.
 * الشروط كلها لازمة. لا افتراضي للمستودع أو الفرع. Preview/Development/غير معرّف = رفض نهائي.
 */
export function evaluateEnvironmentPolicy(env = process.env) {
  const vercelEnv = String(env.VERCEL_ENV || "").toLowerCase() || "unknown";
  const base = { vercel_env: vercelEnv, repo: `${PINNED_REPO.owner}/${PINNED_REPO.repo}` };
  const deny = (code, message, extra = {}) => ({ allowed: false, code, message, ...base, ...extra });

  if (vercelEnv !== "production") {
    return deny("env_not_production", "الكتابة على GitHub ممنوعة خارج Production (Preview/Development/محلي).");
  }
  if (String(env.ZAHLA_ALLOW_GITHUB_WRITES || "") !== "1") {
    return deny("writes_disabled", "الكتابة على GitHub معطّلة افتراضياً (لا يوجد تفعيل صريح).");
  }
  if (!env.GITHUB_TOKEN) return deny("token_missing", "GITHUB_TOKEN غير موجود.");

  const owner = String(env.GITHUB_OWNER || "");
  const repo = String(env.GITHUB_REPO || "");
  if (!owner || !repo) return deny("repo_not_set", "GITHUB_OWNER وGITHUB_REPO يجب تحديدهما صراحة (لا قيم افتراضية).");
  if (owner.toLowerCase() !== PINNED_REPO.owner.toLowerCase() || repo.toLowerCase() !== PINNED_REPO.repo.toLowerCase()) {
    return deny("repo_mismatch", "المستودع المحدد لا يطابق المستودع المسموح به.");
  }

  let branch;
  try {
    branch = validateBranchName(String(env.GITHUB_BRANCH || ""));
  } catch (e) {
    return deny(e.code || "branch_invalid", "GITHUB_BRANCH يجب تحديده صراحة وبشكل صالح (لا فرع افتراضي).");
  }
  if (NEVER_WRITE_BRANCHES.includes(branch.toLowerCase())) {
    return deny("branch_forbidden", "الكتابة على main/master ممنوعة حتى من Production.", { branch });
  }
  const allow = String(env.ZAHLA_GITHUB_WRITE_BRANCHES || "")
    .split(",").map((s) => s.trim()).filter(Boolean);
  if (!allow.includes(branch)) {
    return deny("branch_not_allowlisted", "الفرع غير موجود في قائمة السماح ZAHLA_GITHUB_WRITE_BRANCHES.", { branch });
  }
  return { allowed: true, code: "env_ok", message: "ok", ...base, branch, owner: PINNED_REPO.owner, repo_name: PINNED_REPO.repo };
}

/* تطبيع المسار + رفض كل أشكال التحايل. لا يغيّر المسار بصمت: أي شيء مريب يُرفض. */
export function normalizeWritePath(input) {
  if (typeof input !== "string" || !input) fail("path_invalid", "مسار الملف غير صالح.");
  if (input !== input.trim()) fail("path_invalid", "مسار الملف يحتوي مسافات طرفية.");
  if (/[\u0000-\u001f\u007f\\]/.test(input)) fail("path_invalid", "مسار الملف يحتوي أحرفاً غير مسموحة.");
  if (/%[0-9a-f]{2}/i.test(input)) fail("path_invalid", "مسار الملف يحتوي ترميزاً مشفّراً.");
  if (input.startsWith("/") || input.includes("//")) fail("path_invalid", "مسار الملف يجب أن يكون نسبياً ونظيفاً.");
  const nfc = input.normalize("NFC");
  if (nfc !== input.normalize("NFKC")) fail("path_invalid", "مسار الملف يحتوي أحرف توافق غير مسموحة.");
  if (nfc !== input) fail("path_invalid", "مسار الملف غير مطبّع (Unicode).");
  if (!/^[A-Za-z0-9._\-\/\[\]()@+ ]+$/.test(input) || /[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(input)) {
    fail("path_invalid", "مسار الملف يحتوي أحرفاً غير مسموحة.");
  }
  const parts = input.split("/");
  for (const seg of parts) {
    if (!seg || seg === "." || seg === ".." || /[. ]$/.test(seg) && seg !== "") fail("path_invalid", "مسار الملف يحتوي جزءاً غير صالح.");
  }
  return input;
}

export function assertPathAllowed(path) {
  const p = normalizeWritePath(path);
  const lower = p.toLowerCase();
  for (const d of DENY_PREFIXES) {
    if (lower.startsWith(d.toLowerCase())) fail("path_denied", "هذا المسار ضمن قائمة المنع.");
  }
  for (const w of DENY_PATH_SUBSTRINGS) {
    if (lower.includes(w)) fail("path_denied", "هذا المسار يخص مناطق حساسة (أمان/صلاحيات/إدارة/والم/نقاط/مزودين).");
  }
  const base = lower.split("/").pop();
  for (const re of DENY_BASENAME_PATTERNS) {
    if (re.test(base)) fail("path_denied", "هذا الملف ضمن قائمة المنع.");
  }
  const rule = ALLOWED_RULES.find((r) => p.startsWith(r.root));
  if (!rule) fail("path_not_allowlisted", "المسار خارج قائمة السماح.");
  const dot = base.lastIndexOf(".");
  const ext = dot >= 0 ? base.slice(dot) : "";
  if (!rule.extensions.includes(ext)) fail("path_not_allowlisted", "امتداد الملف خارج قائمة السماح.");
  return p;
}

/*
 * ربط الاعتماد بالأمر والملف والعملية: الاعتماد حاصل على أمر rollback أُنشئ (قبل الاعتماد) وفيه
 * input_data.target_command_id و input_data.path. هنا نشترط وجودهما ومطابقتهما للـ snapshot غير القابل للتغيير.
 * الاعتماد إلزامي دائماً بصرف النظر عن requires_approval.
 */
export function assertApprovalBinding({ rollbackCommand, targetCommandId, snapshotPath, operation }) {
  if (!rollbackCommand || typeof rollbackCommand !== "object") fail("approval_missing", "أمر Rollback غير موجود.");
  if (rollbackCommand.approval_status !== "approved") fail("approval_required", "لا يمكن الكتابة قبل اعتماد الأمر.");
  if (operation !== "restore_file" && operation !== "delete_file") fail("operation_invalid", "نوع العملية غير مدعوم.");
  const input = rollbackCommand.input_data && typeof rollbackCommand.input_data === "object" ? rollbackCommand.input_data : {};
  if (input.mode !== "rollback") fail("approval_binding_mode", "الأمر غير مُنشأ كـ rollback.");
  const storedTarget = typeof input.target_command_id === "string" ? input.target_command_id.trim() : "";
  if (!storedTarget) fail("approval_binding_target", "الأمر المعتمد لا يحدد الأمر المستهدف.");
  if (storedTarget !== targetCommandId) fail("approval_binding_target", "الأمر المستهدف لا يطابق ما اعتُمد.");
  if (typeof input.path !== "string" || !input.path) fail("approval_binding_path", "الأمر المعتمد لا يحدد الملف.");
  if (normalizeWritePath(input.path) !== normalizeWritePath(snapshotPath)) {
    fail("approval_binding_path", "الملف في الـ snapshot لا يطابق الملف المعتمد.");
  }
  return true;
}

/* SHA blob كما يحسبه git (للتحقق من أن الملف الحالي هو ما نتج عن الأمر الأصلي). */
export function gitBlobSha(content) {
  const buf = Buffer.from(String(content), "utf8");
  return createHash("sha1").update(`blob ${buf.length}\0`).update(buf).digest("hex");
}

/*
 * منع التراجع فوق تعديلات أحدث: يجب أن يكون SHA الحالي على الفرع = SHA المتوقع بعد الأمر الأصلي.
 * يُشتق المتوقع من new_sha أو من new_content (بحساب git blob) — لا يُقبل غيابهما معاً.
 */
export function assertShaPrecondition({ currentFile, expectedSha, expectedContent, operation }) {
  if (!currentFile || typeof currentFile !== "object") fail("sha_missing", "تعذر قراءة الملف الحالي.");
  if (!currentFile.exists) fail("sha_missing", "الملف الحالي غير موجود على الفرع.");
  if (typeof currentFile.sha !== "string" || !/^[0-9a-f]{40}$/.test(currentFile.sha)) fail("sha_missing", "SHA الملف الحالي غير متاح.");
  let expected = typeof expectedSha === "string" && /^[0-9a-f]{40}$/.test(expectedSha) ? expectedSha : null;
  if (!expected && typeof expectedContent === "string") expected = gitBlobSha(expectedContent);
  if (!expected) fail("sha_expected_missing", "لا توجد بيانات كافية للتحقق من أن الملف لم يتغير بعد الأمر الأصلي.");
  if (currentFile.sha !== expected) fail("sha_mismatch", "الملف الحالي تغيّر بعد الأمر الأصلي؛ تم إيقاف الكتابة.");
  if (typeof currentFile.content === "string" && gitBlobSha(currentFile.content) !== currentFile.sha) {
    fail("sha_inconsistent", "SHA لا يطابق محتوى الملف المقروء.");
  }
  if (operation !== "restore_file" && operation !== "delete_file") fail("operation_invalid", "نوع العملية غير مدعوم.");
  return true;
}

/*
 * التحقق من المستودع والفرع من مصدر موثوق (GitHub نفسه) — طلبات GET فقط، بلا إنشاء فروع:
 *  - full_name للمستودع يطابق المثبّت، والفرع ليس الفرع الافتراضي للمستودع ولا main/master، والفرع موجود.
 * fetchJson(url) تُحقن (تحمل التوكن وتقيّد المضيف في المسار الفعلي).
 */
export async function verifyRepoAndBranch({ fetchJson, branch }) {
  const { owner, repo } = PINNED_REPO;
  const info = await fetchJson(`https://api.github.com/repos/${owner}/${repo}`);
  const full = String(info?.full_name || "").toLowerCase();
  if (full !== `${owner}/${repo}`.toLowerCase()) fail("repo_unverified", "تعذر التحقق من هوية المستودع.");
  const def = String(info?.default_branch || "");
  if (!def) fail("repo_unverified", "تعذر تحديد الفرع الافتراضي للمستودع.");
  if (branch === def || NEVER_WRITE_BRANCHES.includes(branch.toLowerCase())) {
    fail("branch_forbidden", "الكتابة على الفرع الافتراضي أو main ممنوعة.");
  }
  const b = await fetchJson(`https://api.github.com/repos/${owner}/${repo}/branches/${encodeURIComponent(branch)}`);
  if (!b || b.name !== branch) fail("branch_missing", "الفرع غير موجود (لن يُنشأ تلقائياً).");
  return { default_branch: def, protected: b.protected === true };
}

/*
 * فحص مجمّع متزامن يُستدعى داخل دالتي PUT/DELETE قبل أي fetch (دفاع بالعمق).
 * يعيد التقييم كاملاً: البيئة + المسار + الـ SHA + الربط.
 */
export function assertWriteAllowed({ env = process.env, path, operation, currentFile, expectedSha, expectedContent, rollbackCommand, targetCommandId }) {
  const policy = evaluateEnvironmentPolicy(env);
  if (!policy.allowed) fail(policy.code, policy.message);
  const p = assertPathAllowed(path);
  assertApprovalBinding({ rollbackCommand, targetCommandId, snapshotPath: p, operation });
  assertShaPrecondition({ currentFile, expectedSha, expectedContent, operation });
  return { policy, path: p };
}

export function sha256Hex(content) {
  return createHash("sha256").update(Buffer.from(String(content), "utf8")).digest("hex");
}

/*
 * تطابق الفرع: rollback يجب أن يتم على الفرع نفسه الذي نُفّذ عليه الأمر الأصلي، ولا يُقبل فرع أصلي مجهول.
 * (أوامر قديمة كُتبت على main بلا حقل فرع تُرفض: لا تراجع عبر فروع مختلفة.)
 */
export function assertBranchContinuity({ originalBranch, writeBranch }) {
  if (typeof originalBranch !== "string" || !originalBranch) {
    fail("branch_unknown", "الفرع الذي نُفّذ عليه الأمر الأصلي غير مسجّل؛ لا يمكن التراجع.");
  }
  if (typeof writeBranch !== "string" || originalBranch !== writeBranch) {
    fail("branch_continuity", "فرع الأمر الأصلي لا يطابق فرع الكتابة الحالي؛ لا تراجع عبر فروع مختلفة.");
  }
  return true;
}

/* سلامة الـ snapshot: بصمة المحتوى السابق يجب أن تطابق SHA المسجّل (لا يُقبل snapshot بلا SHA أو معدَّل). */
export function assertSnapshotIntegrity({ previousExists, previousContent, previousSha }) {
  if (!previousExists) return true;
  if (typeof previousSha !== "string" || !/^[0-9a-f]{40}$/.test(previousSha)) {
    fail("snapshot_unbound", "الـ snapshot لا يحمل SHA للمحتوى السابق.");
  }
  if (typeof previousContent !== "string" || gitBlobSha(previousContent) !== previousSha) {
    fail("snapshot_tampered", "محتوى الـ snapshot لا يطابق SHA المسجّل.");
  }
  return true;
}

/*
 * ربط الاعتماد بالتعديل (edit_files): الحقول المعتمدة يجب أن تكون مسجّلة في الأمر وقت الاعتماد
 * (approved_path / approved_branch / approved_operation / approved_content_sha256 / approved_base_sha)
 * وتطابق ما سيُكتب فعلياً. غيابها = رفض (الكتابة مغلقة حتى يُسجَّل الربط؛ يحتاج تعديل DB بموافقة منفصلة).
 */
export function assertEditBinding({ inputData, path, branch, content, baseSha }) {
  const i = inputData && typeof inputData === "object" ? inputData : {};
  const req = (k) => {
    if (typeof i[k] !== "string" || !i[k]) fail("approval_not_bound", `الأمر لا يحمل ${k}: لم يُربط الاعتماد بالمحتوى.`);
    return i[k];
  };
  if (req("approved_operation") !== "edit_file") fail("approval_binding_operation", "العملية المعتمدة لا تطابق.");
  if (normalizeWritePath(req("approved_path")) !== normalizeWritePath(path)) fail("approval_binding_path", "المسار المعتمد لا يطابق.");
  if (req("approved_repo") !== `${PINNED_REPO.owner}/${PINNED_REPO.repo}`) fail("approval_binding_repo", "المستودع المعتمد لا يطابق المستودع المثبّت.");
  if (req("approved_branch") !== branch) fail("approval_binding_branch", "الفرع المعتمد لا يطابق فرع الكتابة.");
  if (typeof content !== "string") fail("approval_binding_content", "لا يوجد محتوى للتحقق.");
  if (req("approved_content_sha256").toLowerCase() !== sha256Hex(content)) {
    fail("approval_binding_content", "بصمة المحتوى تغيّرت بعد الاعتماد.");
  }
  if (req("approved_base_sha") !== baseSha) fail("approval_binding_base", "الملف الأساسي على الفرع تغيّر بعد الاعتماد.");
  return true;
}

/*
 * ربط اعتماد Rollback بسياق الكتابة كاملاً: المستودع، الفرع، الملف، الأمر المستهدف، العملية، SHA الملف الحالي،
 * وبصمة النسخة المسترجعة (sha256 للمحتوى السابق أو "deleted"). غياب أي حقل = رفض.
 */
export function assertRollbackContextBinding({ inputData, path, branch, targetCommandId, operation, currentSha, previousContent }) {
  const i = inputData && typeof inputData === "object" ? inputData : {};
  const req = (k) => {
    if (typeof i[k] !== "string" || !i[k]) fail("approval_not_bound", `أمر Rollback لا يحمل ${k}: لم يُربط الاعتماد بالسياق.`);
    return i[k];
  };
  if (req("approved_operation") !== "rollback") fail("approval_binding_operation", "العملية المعتمدة ليست rollback.");
  if (req("approved_repo") !== `${PINNED_REPO.owner}/${PINNED_REPO.repo}`) fail("approval_binding_repo", "المستودع المعتمد لا يطابق المستودع المثبّت.");
  if (req("approved_branch") !== branch) fail("approval_binding_branch", "الفرع المعتمد لا يطابق فرع الكتابة.");
  if (normalizeWritePath(req("approved_path")) !== normalizeWritePath(path)) fail("approval_binding_path", "المسار المعتمد لا يطابق.");
  if (req("approved_target_command_id") !== targetCommandId) fail("approval_binding_target", "الأمر المستهدف لا يطابق ما اعتُمد.");
  if (req("approved_restore_operation") !== operation) fail("approval_binding_operation", "عملية الاسترجاع لا تطابق ما اعتُمد.");
  if (req("approved_base_sha") !== currentSha) fail("approval_binding_base", "الملف الحالي على الفرع تغيّر بعد الاعتماد.");
  const restored = operation === "delete_file" ? "deleted" : sha256Hex(typeof previousContent === "string" ? previousContent : "\u0000invalid");
  if (req("approved_restored_sha256") !== restored) fail("approval_binding_restored", "بصمة النسخة المسترجعة لا تطابق ما اعتُمد.");
  return true;
}

/* فحص كتابة التعديل (edit_files): بيئة + مسار + اعتماد + ربط المحتوى. */
export function assertEditWriteAllowed({ env = process.env, path, inputData, approvalStatus, currentFile, content, branch }) {
  const policy = evaluateEnvironmentPolicy(env);
  if (!policy.allowed) fail(policy.code, policy.message);
  if (branch !== policy.branch) fail("branch_mismatch", "الفرع المطلوب لا يطابق الفرع المصرّح به.");
  if (approvalStatus !== "approved") fail("approval_required", "لا يمكن الكتابة قبل اعتماد الأمر.");
  const p = assertPathAllowed(path);
  if (!currentFile || typeof currentFile.sha !== "string" || !/^[0-9a-f]{40}$/.test(currentFile.sha)) {
    fail("sha_missing", "تعذر قراءة SHA الملف الحالي على الفرع.");
  }
  if (typeof currentFile.content === "string" && gitBlobSha(currentFile.content) !== currentFile.sha) {
    fail("sha_inconsistent", "SHA لا يطابق محتوى الملف المقروء.");
  }
  assertEditBinding({ inputData, path: p, branch, content, baseSha: currentFile.sha });
  return { policy, path: p };
}

/* حقول سجل التدقيق: قائمة بيضاء فقط، بلا أسرار ولا محتوى ملفات. */
export function auditFields({ decision, code, path, operation, branch, vercelEnv, targetCommandId, currentSha }) {
  const safe = (v, n = 200) => (typeof v === "string" ? v.slice(0, n) : null);
  return {
    decision: decision === "allowed" ? "allowed" : "blocked",
    reason_code: safe(code, 60),
    repo: `${PINNED_REPO.owner}/${PINNED_REPO.repo}`,
    branch: safe(branch, 100),
    path: safe(path, 300),
    operation: safe(operation, 30),
    vercel_env: safe(vercelEnv, 20),
    target_command_id: safe(targetCommandId, 64),
    current_sha: typeof currentSha === "string" && /^[0-9a-f]{40}$/.test(currentSha) ? currentSha : null,
  };
}

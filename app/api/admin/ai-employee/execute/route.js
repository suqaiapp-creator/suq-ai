import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { mapProjectTree } from "../../../../../lib/ai-employee/project-map";

import { analyzeProjectDependencies } from "../../../../../lib/ai-employee/project-dependencies";
import {
  PINNED_REPO,
  GuardError,
  evaluateEnvironmentPolicy,
  verifyRepoAndBranch,
  assertEditWriteAllowed,
  auditFields,
  sha256Hex,
} from "../../../../../lib/ai-employee/github-write-guard";

export const runtime = "nodejs";

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL;

const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY;

const GITHUB_TOKEN =
  process.env.GITHUB_TOKEN;

/* B1-ج: المستودع مثبّت في الكود (لا قيم من env ولا افتراضات). main هنا للقراءة فقط ولا يُستعمل أبداً للكتابة. */
const GITHUB_OWNER = PINNED_REPO.owner;

const GITHUB_REPO = PINNED_REPO.repo;

const GITHUB_READ_BRANCH =
  "main";

const GITHUB_REPO_URL_PREFIX = `https://api.github.com/repos/${PINNED_REPO.owner}/${PINNED_REPO.repo}`;

const MAX_FILE_SIZE =
  500000;

/*
 * ---------------------------------------------------------
 * BASIC HELPERS
 * ---------------------------------------------------------
 */

function json(data, status = 200) {
  return NextResponse.json(
    data,
    { status }
  );
}

function safeLog(
  serviceClient,
  commandId,
  event,
  data = {}
) {
  return serviceClient
    .from("ai_employee_commands")
    .select("execution_log")
    .eq("id", commandId)
    .single()
    .then(async ({ data: command, error }) => {
      if (error) {
        return;
      }

      const currentLog =
        Array.isArray(
          command?.execution_log
        )
          ? command.execution_log
          : [];

      const nextLog = [
        ...currentLog,
        {
          event,
          timestamp:
            new Date().toISOString(),
          data,
        },
      ];

      await serviceClient
        .from("ai_employee_commands")
        .update({
          execution_log:
            nextLog,
        })
        .eq("id", commandId);
    });
}

function normalizePath(input) {
  try {
    const path = normalizeDirectoryPath(input);
    return path || "";
  } catch {
    return "";
  }
}

function safeLogValue(value) {
  if (
    value === null ||
    value === undefined
  ) {
    return value;
  }

  if (
    typeof value === "string"
  ) {
    if (
      value.length >
      5000
    ) {
      return (
        value.slice(
          0,
          5000
        ) +
        "\n...[truncated]"
      );
    }

    return value;
  }

  if (
    Array.isArray(value)
  ) {
    return value
      .slice(0, 100)
      .map(
        safeLogValue
      );
  }

  if (
    typeof value === "object"
  ) {
    const output = {};

    for (
      const [
        key,
        item
      ] of Object.entries(
        value
      )
    ) {
      output[key] =
        safeLogValue(
          item
        );
    }

    return output;
  }

  return value;
}

/*
 * ---------------------------------------------------------
 * GITHUB
 * ---------------------------------------------------------
 */

async function githubRequest(
  url,
  options = {}
) {
  if (
    !GITHUB_TOKEN
  ) {
    throw new Error(
      "GITHUB_TOKEN غير موجود في Vercel Environment Variables."
    );
  }

  /* B1-ج: التوكن لا يُرسل إلا إلى المستودع المثبّت، وأي طلب غير GET يمر حصراً عبر githubWrite المحمي. */
  const { writeAuthorized, ...fetchOptions } = options;
  if (typeof url !== "string" || !(url === GITHUB_REPO_URL_PREFIX || url.startsWith(GITHUB_REPO_URL_PREFIX + "/") || url.startsWith(GITHUB_REPO_URL_PREFIX + "?"))) {
    throw new GuardError("url_not_allowed", "وجهة GitHub غير مسموحة.");
  }
  const method = String(fetchOptions.method || "GET").toUpperCase();
  if (method !== "GET" && writeAuthorized !== true) {
    throw new GuardError("write_not_authorized", "طلب كتابة على GitHub بدون تفويض الحارس.");
  }
  options = writeAuthorized === true ? { ...fetchOptions, redirect: "error" } : fetchOptions;

  const response =
    await fetch(
      url,
      {
        ...options,
        headers: {
          Accept:
            "application/vnd.github+json",
          Authorization:
            `Bearer ${GITHUB_TOKEN}`,
          "X-GitHub-Api-Version":
            "2022-11-28",
          ...(options.headers ||
            {}),
        },
        cache:
          "no-store",
      }
    );

  const text =
    await response.text();

  let data;

  try {
    data =
      text
        ? JSON.parse(text)
        : null;
  } catch {
    data = {
      raw: text,
    };
  }

  if (
    !response.ok
  ) {
    throw new Error(
      `GitHub API ${response.status}: ${
        data?.message ||
        text ||
        "Unknown error"
      }`
    );
  }

  return data;
}

async function githubGet(
  url
) {
  return githubRequest(
    url,
    {
      method:
        "GET",
    }
  );
}

// Directory listing only: never fetch file contents or follow symlinks.
function normalizeDirectoryPath(value = "") {
  if (typeof value !== "string") throw new Error("مسار المجلد غير صالح.");
  const path = value.trim();
  if (path === "" || path === ".") return "";
  if (path.length > 500 || path.startsWith("/") || path.includes("%") || /[\\\x00-\x1f\x7f]/.test(path)) {
    throw new Error("مسار المجلد غير صالح.");
  }
  if (path.split("/").some(segment => {
    const name = segment.toLowerCase();
    return !name || name === "." || name === ".." ||
      [".git", ".vercel", ".next", "node_modules", ".env", ".npmrc", ".netrc"].includes(name) ||
      name.startsWith(".env.") || name === ".envrc" ||
      ["id_rsa", "id_ed25519", "credentials.json", "service-account.json"].includes(name) ||
      /\.(pem|key|p12|pfx|jks|keystore)$/.test(name);
  })) throw new Error("الوصول إلى هذا المسار غير مسموح.");
  return path;
}

async function githubListDirectory(path, ref = GITHUB_READ_BRANCH) {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${encoded}?ref=${encodeURIComponent(ref)}`;
  const data = await githubRequest(url, { method: "GET", redirect: "error", signal: AbortSignal.timeout(10000) });
  if (!Array.isArray(data)) throw new Error("المسار ليس مجلدًا صالحًا.");
  const entries = [];
  for (const item of data) {
    if (!item || !["file", "dir"].includes(item.type) || item.submodule_git_url || typeof item.path !== "string" || typeof item.name !== "string") continue;
    if (item.name.includes("/") || item.path !== (path ? `${path}/${item.name}` : item.name)) continue;
    try { if (!normalizeDirectoryPath(item.path)) continue; } catch { continue; }
    entries.push({ name: item.name, path: item.path, type: item.type, size: item.type === "file" && Number.isSafeInteger(item.size) ? item.size : null });
  }
  entries.sort((a,b) => a.type === b.type ? a.path.localeCompare(b.path) : a.type === "dir" ? -1 : 1);
  return {
    path, repository: `${GITHUB_OWNER}/${GITHUB_REPO}`, branch: GITHUB_READ_BRANCH,
    entries: entries.slice(0, 200), total_visible_entries: entries.length,
    returned_entries: Math.min(entries.length, 200),
    truncated: entries.length > 200 || data.length >= 1000,
    recursive: false, github_read: true, github_write_used: false,
    files_modified: false, files_created: false, openai_used: false,
    runway_used: false, points_charged: 0,
    note: "عرض مستوى واحد فقط؛ قد تكون القائمة غير مكتملة بسبب حدود GitHub أو حد العرض. لا تتضمن محتويات الملفات."
  };
}

// طبقة قديمة إضافية (تبقى كما هي)؛ الحارس المركزي أضيق منها ويُطبَّق قبلها.
const WRITE_PROTECTED = [
  /^\.github\//i, /^\.env/i, /^package(-lock)?\.json$/i, /^next\.config\./i, /^vercel\.json$/i,
  /^middleware\.(js|ts)$/i, /^lib\/security\//i, /^lib\/ai-employee\/security\.js$/i,
  /^lib\/supabase\//i, /^app\/api\/admin\//i, /^app\/admin\//i, /^scripts\//i,
];

/*
 * المسار الوحيد لكتابة GitHub في هذا الملف. يعيد تقييم الحارس كاملاً (بيئة + اعتماد + مسار + ربط البصمة + SHA)
 * قبل أي fetch، ولا يقبل فرعاً إلا ما أقرّته سياسة البيئة (لا main، لا افتراضي).
 */
async function githubWrite({
  path,
  content,
  baseFile,
  message,
  branch,
  inputData,
  approvalStatus,
}) {
  assertEditWriteAllowed({
    env: process.env,
    path,
    inputData,
    approvalStatus,
    currentFile: baseFile,
    content,
    branch,
  });
  if (WRITE_PROTECTED.some((re) => re.test(String(path || "")))) {
    throw new Error("هذا الملف محمي ولا يمكن للموظف الذكي تعديله.");
  }
  const encodedPath =
    path
      .split("/")
      .map(
        encodeURIComponent
      )
      .join("/");

  const url =
    `${GITHUB_REPO_URL_PREFIX}/contents/${encodedPath}`;

  const encodedContent =
    Buffer.from(
      content,
      "utf8"
    ).toString(
      "base64"
    );

  return githubRequest(
    url,
    {
      method:
        "PUT",
      writeAuthorized: true,
      body:
        JSON.stringify({
          message,
          content:
            encodedContent,
          branch,
          sha: baseFile.sha,
        }),
      headers: {
        "Content-Type":
          "application/json",
      },
    }
  );
}

// Local content guard: reject suspected credentials without exposing their values.
function assertSafeFileContent(content) {
  if (typeof content !== "string" || content.includes("\u0000")) {
    throw new Error("محتوى الملف غير صالح للقراءة النصية.");
  }
  const knownSecrets = [
    "OPENAI_API_KEY", "GITHUB_TOKEN", "SUPABASE_SERVICE_ROLE_KEY",
    "RUNWAYML_API_SECRET", "VERCEL_TOKEN", "DATABASE_URL", "POSTGRES_PASSWORD",
    "STRIPE_SECRET_KEY", "SUPABASE_SECRET_KEY",
  ].map(name => process.env[name]).filter(value => typeof value === "string" && value.length >= 8);
  const patterns = [
    /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b/,
    /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/,
    /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
    /\bsb_secret_[A-Za-z0-9_-]{10,}\b/,
    /\b(?:sk_live|rk_live)_[A-Za-z0-9]{16,}\b/,
    /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/,
    /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{10,}\b/,
    /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|https?):\/\/[^\s/@:]+:[^\s/@]+@/i,
    /\bBearer\s+[A-Za-z0-9_.~-]{20,}/i,
    /\b(?:[A-Za-z0-9_]*(?:API_KEY|API_SECRET|ACCESS_TOKEN|REFRESH_TOKEN|SERVICE_ROLE_KEY|PRIVATE_KEY|CLIENT_SECRET|PASSWORD|SECRET_KEY|AUTH_TOKEN|GITHUB_TOKEN|DATABASE_URL|apiKey|apiSecret|accessToken|clientSecret|privateKey)[A-Za-z0-9_]*)["']?\s*[:=]\s*["'`][^"'`\r\n]{8,}["'`]/i,
    /^\s*(?:export\s+)?[A-Za-z0-9_]*(?:API_KEY|API_SECRET|TOKEN|PASSWORD|SECRET_KEY|SERVICE_ROLE_KEY)\s*=\s*[A-Za-z0-9_+\/=-]{8,}\s*$/im,
  ];
  if (knownSecrets.some(value => content.includes(value)) || patterns.some(pattern => pattern.test(content))) {
    throw new Error("تم رفض محتوى الملف لوجود بيانات حساسة محتملة.");
  }
}

async function githubReadFile(path, ref = GITHUB_READ_BRANCH) {
  if (!path || normalizePath(path) !== path) {
    throw new Error("الوصول إلى هذا المسار غير مسموح.");
  }
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`;
  const data = await githubRequest(url, {
    method: "GET", redirect: "error", signal: AbortSignal.timeout(10000),
  });
  if (data?.type !== "file" || data.path !== path || data.submodule_git_url ||
      data.encoding !== "base64" || typeof data.content !== "string" ||
      !/^[a-f0-9]{40}$/i.test(data.sha || "") ||
      !Number.isSafeInteger(data.size) || data.size < 0 || data.size > MAX_FILE_SIZE ||
      data.content.length > MAX_FILE_SIZE * 2 + 100) {
    throw new Error("استجابة الملف غير صالحة أو حجم الملف غير مسموح.");
  }
  const bytes = Buffer.from(data.content.replace(/\n/g, ""), "base64");
  if (bytes.length !== data.size || bytes.length > MAX_FILE_SIZE) {
    throw new Error("حجم الملف غير مطابق.");
  }
  const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  assertSafeFileContent(content);
  return { path, sha: data.sha, content, size: bytes.length };
}

/*
 * ---------------------------------------------------------
 * CODE ANALYSIS
 * ---------------------------------------------------------
 */

function analyzeCode(
  path,
  content
) {
  const lines =
    content.split("\n");

  const imports =
    lines.filter(
      (line) =>
        /^\s*(import|const .*require\()/.test(
          line
        )
    ).length;

  const exports =
    lines.filter(
      (line) =>
        /^\s*export\b/.test(
          line
        )
    ).length;

  const functions =
    (
      content.match(
        /\bfunction\s+\w+\s*\(/g
      ) || []
    ).length;

  const asyncFunctions =
    (
      content.match(
        /\basync\s+function\b/g
      ) || []
    ).length;

  const todos =
    (
      content.match(
        /\bTODO\b/gi
      ) || []
    ).length;

  const consoleLogs =
    (
      content.match(
        /\bconsole\.(log|error|warn)\s*\(/g
      ) || []
    ).length;

  const apiRoutes =
    path.includes(
      "/api/"
    );

  return {
    path,
    size_bytes:
      Buffer.byteLength(
        content,
        "utf8"
      ),
    lines:
      lines.length,
    imports,
    exports,
    functions,
    async_functions:
      asyncFunctions,
    todos,
    console_logs:
      consoleLogs,
    api_route:
      apiRoutes,
    notes: [
      todos > 0
        ? "يوجد TODO داخل الملف."
        : null,
      consoleLogs > 0
        ? "يوجد console logging داخل الملف."
        : null,
      apiRoutes
        ? "الملف يبدو كمسار API."
        : null,
    ].filter(
      Boolean
    ),
  };
}

function suggestChanges(
  path,
  content
) {
  const suggestions =
    [];

  if (
    content.includes(
      "console.log("
    )
  ) {
    suggestions.push(
      "مراجعة console.log واستبداله بتسجيل آمن عند الحاجة."
    );
  }

  if (
    content.includes(
      "TODO"
    )
  ) {
    suggestions.push(
      "مراجعة عناصر TODO المفتوحة."
    );
  }

  if (
    content.length >
    MAX_FILE_SIZE
  ) {
    suggestions.push(
      "الملف أكبر من الحد المسموح."
    );
  }

  return {
    path,
    suggestions,
    count:
      suggestions.length,
  };
}

function buildEditPreview(
  oldContent,
  newContent
) {
  const oldLines =
    oldContent.split("\n");

  const newLines =
    newContent.split("\n");

  let firstChangedLine =
    null;

  const max =
    Math.max(
      oldLines.length,
      newLines.length
    );

  for (
    let i = 0;
    i < max;
    i += 1
  ) {
    if (
      oldLines[i] !==
      newLines[i]
    ) {
      firstChangedLine =
        i + 1;
      break;
    }
  }

  return {
    changed:
      oldContent !==
      newContent,
    old_size:
      Buffer.byteLength(
        oldContent,
        "utf8"
      ),
    new_size:
      Buffer.byteLength(
        newContent,
        "utf8"
      ),
    old_lines:
      oldLines.length,
    new_lines:
      newLines.length,
    first_changed_line:
      firstChangedLine,
  };
}

/*
 * ---------------------------------------------------------
 * BUILD PREFLIGHT
 * ---------------------------------------------------------
 */

function analyzePackageJson(
  content
) {
  let pkg;

  try {
    pkg =
      JSON.parse(
        content
      );
  } catch {
    return {
      passed: false,
      reason:
        "package.json غير صالح JSON.",
      scripts: {},
      dependency_count: 0,
      dev_dependency_count: 0,
      has_next: false,
      has_react: false,
      has_react_dom: false,
    };
  }

  const scripts =
    pkg?.scripts ||
    {};

  const dependencies =
    pkg?.dependencies ||
    {};

  const devDependencies =
    pkg?.devDependencies ||
    {};

  return {
    passed: true,
    reason:
      null,
    scripts,
    dependency_count:
      Object.keys(
        dependencies
      ).length,
    dev_dependency_count:
      Object.keys(
        devDependencies
      ).length,
    has_next:
      Boolean(
        dependencies.next ||
          devDependencies.next
      ),
    has_react:
      Boolean(
        dependencies.react ||
          devDependencies.react
      ),
    has_react_dom:
      Boolean(
        dependencies[
          "react-dom"
        ] ||
          devDependencies[
            "react-dom"
          ]
      ),
  };
}

async function runBuildPreflight() {
  const packageFile =
    await githubReadFile(
      "package.json"
    );

  const packageAnalysis =
    analyzePackageJson(
      packageFile.content
    );

  const failedChecks =
    [];

  if (
    !packageAnalysis.passed
  ) {
    failedChecks.push(
      "package.json غير صالح."
    );
  }

  if (
    !packageAnalysis.scripts
      ?.build
  ) {
    failedChecks.push(
      "لا يوجد script باسم build في package.json."
    );
  }

  if (
    !packageAnalysis.has_next
  ) {
    failedChecks.push(
      "Next.js غير موجود في dependencies."
    );
  }

  if (
    !packageAnalysis.has_react
  ) {
    failedChecks.push(
      "React غير موجود في dependencies."
    );
  }

  if (
    !packageAnalysis.has_react_dom
  ) {
    failedChecks.push(
      "React DOM غير موجود في dependencies."
    );
  }

  return {
    build_mode:
      "preflight",

    build_executed:
      false,

    passed:
      failedChecks.length ===
      0,

    failed_checks:
      failedChecks,

    package:
      packageAnalysis,

    repository:
      `${GITHUB_OWNER}/${GITHUB_REPO}`,

    branch:
      GITHUB_READ_BRANCH,

    safety: {
      files_modified:
        false,
      files_created:
        false,
      github_write_used:
        false,
      deployment_triggered:
        false,
      openai_used:
        false,
      runway_used:
        false,
      points_charged:
        0,
      estimated_cost_usd:
        0,
    },

    note:
      "تم إجراء فحص Build Preflight آمن من GitHub. لم يتم تشغيل npm build داخل Vercel Serverless.",
  };
}

/*
 * ---------------------------------------------------------
 * VERCEL BUILD STATUS THROUGH GITHUB
 * ---------------------------------------------------------
 */

async function getGithubBranchHead() {
  const url =
    `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}` +
    `/commits/${encodeURIComponent(GITHUB_READ_BRANCH)}`;

  const data =
    await githubGet(
      url
    );

  if (!data?.sha) {
    throw new Error(
      "تعذر معرفة آخر Commit في GitHub."
    );
  }

  return {
    sha:
      data.sha,
    message:
      data?.commit?.message ||
      null,
    author:
      data?.commit?.author?.name ||
      null,
    date:
      data?.commit?.author?.date ||
      null,
  };
}

async function getGithubCommitStatuses(
  commitSha
) {
  const url =
    `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}` +
    `/commits/${encodeURIComponent(commitSha)}/status`;

  const data =
    await githubGet(
      url
    );

  return {
    state:
      data?.state ||
      "pending",

    total_count:
      Number(
        data?.total_count ||
          0
      ),

    statuses:
      Array.isArray(
        data?.statuses
      )
        ? data.statuses.map(
            (status) => ({
              state:
                status?.state ||
                null,
              context:
                status?.context ||
                null,
              description:
                status?.description ||
                null,
              target_url:
                status?.target_url ||
                null,
              updated_at:
                status?.updated_at ||
                null,
            })
          )
        : [],
  };
}

function findVercelStatus(
  statuses
) {
  const list =
    Array.isArray(
      statuses
    )
      ? statuses
      : [];

  return (
    list.find(
      (status) =>
        String(
          status?.context ||
            ""
        )
          .toLowerCase()
          .includes(
            "vercel"
          )
    ) ||
    null
  );
}

async function waitForVercelBuild(
  commitSha,
  {
    attempts = 8,
    delayMs = 2500,
  } = {}
) {
  let lastStatus =
    null;

  for (
    let attempt = 1;
    attempt <= attempts;
    attempt += 1
  ) {
    const commitStatus =
      await getGithubCommitStatuses(
        commitSha
      );

    lastStatus =
      commitStatus;

    const vercelStatus =
      findVercelStatus(
        commitStatus.statuses
      );

    if (
      vercelStatus
    ) {
      const state =
        String(
          vercelStatus.state ||
            ""
        ).toLowerCase();

      if (
        state ===
        "success"
      ) {
        return {
          completed:
            true,
          success:
            true,
          status:
            vercelStatus,
          commit:
            commitSha,
          attempts:
            attempt,
        };
      }

      if (
        state ===
          "failure" ||
        state ===
          "error"
      ) {
        return {
          completed:
            true,
          success:
            false,
          status:
            vercelStatus,
          commit:
            commitSha,
          attempts:
            attempt,
        };
      }
    }

    if (
      attempt <
      attempts
    ) {
      await new Promise(
        (resolve) =>
          setTimeout(
            resolve,
            delayMs
          )
      );
    }
  }

  return {
    completed:
      false,
    success:
      false,
    status:
      findVercelStatus(
        lastStatus?.statuses
      ),
    commit:
      commitSha,
    attempts,
    last_state:
      lastStatus?.state ||
      "pending",
    statuses:
      lastStatus?.statuses ||
      [],
  };
}

async function runBuildVerification({
  expectedCommitSha =
    null,
} = {}) {
  const head =
    await getGithubBranchHead();

  const commitSha =
    expectedCommitSha ||
    head.sha;

  const preflight =
    await runBuildPreflight();

  if (
    !preflight.passed
  ) {
    return {
      build_mode:
        "github_vercel_status",

      build_executed:
        false,

      build_completed:
        false,

      passed:
        false,

      reason:
        "فشل Build Preflight قبل انتظار نتيجة Vercel.",

      commit:
        commitSha,

      commit_head:
        head,

      preflight,

      vercel:
        null,

      safety: {
        files_modified:
          false,
        files_created:
          false,
        github_write_used:
          false,
        deployment_triggered:
          false,
        openai_used:
          false,
        runway_used:
          false,
        points_charged:
          0,
        estimated_cost_usd:
          0,
      },
    };
  }

  const vercel =
    await waitForVercelBuild(
      commitSha
    );

  const passed =
    vercel.completed ===
      true &&
    vercel.success ===
      true;

  return {
    build_mode:
      "github_vercel_status",

    build_executed:
      vercel.completed ===
      true,

    build_completed:
      vercel.completed ===
      true,

    passed,

    commit:
      commitSha,

    commit_head:
      head,

    preflight,

    vercel,

    safety: {
      files_modified:
        false,
      files_created:
        false,
      github_write_used:
        false,
      deployment_triggered:
        false,
      openai_used:
        false,
      runway_used:
        false,
      points_charged:
        0,
      estimated_cost_usd:
        0,
    },

    note:
      passed
        ? "تم العثور على حالة Vercel ناجحة مرتبطة بالـ Commit."
        : vercel.completed
          ? "ظهرت نتيجة Vercel ولم تكن ناجحة."
          : "لم تظهر نتيجة Vercel خلال فترة الانتظار. لم يتم اعتبار Build ناجحًا.",
  };
}

function appendExecutionLog(
  existing,
  event,
  data = {}
) {
  const current =
    Array.isArray(
      existing
    )
      ? existing
      : [];

  return [
    ...current,
    {
      actor:
        "ai_employee",
      event,
      timestamp:
        new Date().toISOString(),
      ...data,
    },
  ];
}

async function getAuthenticatedClient() {
  const cookieStore =
    await cookies();

  return createServerClient(
    SUPABASE_URL,
    process.env
      .NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll() {},
      },
    }
  );
}

async function markFailed(serviceClient, commandId, executionToken, userId, message) {
  try {
    const { data, error } = await serviceClient.rpc(
      "fail_ai_employee_command_secure",
      {
        p_command_id: commandId,
        p_execution_token: executionToken,
        p_user_id: userId,
        p_error_message: message,
      }
    );
    if (error || data?.success !== true) {
      console.error("Secure failure recording rejected:", error?.message || "Unknown result");
    }
  } catch (error) {
    console.error("Secure failure recording failed:", error?.message);
  }
}

/*
 * ---------------------------------------------------------
 * POST
 * ---------------------------------------------------------
 */

export async function POST(
  request
) {
  let commandId =
    null;

  let executionClaimed = false;
  let executionToken = null;
  let executionUserId = null;

  const serviceClient =
    createSupabaseClient(
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: {
          autoRefreshToken:
            false,
          persistSession:
            false,
        },
      }
    );

  let authenticatedClient =
    null;

  try {
    authenticatedClient =
      await getAuthenticatedClient();

    const {
      data: {
        user,
      },
      error: userError,
    } =
      await authenticatedClient.auth.getUser();

    if (
      userError ||
      !user
    ) {
      return json(
        {
          success:
            false,
          error:
            "يجب تسجيل الدخول.",
        },
        401
      );
    }

    /*
     * ---------------------------------------------------------
     * SUPER ADMIN CHECK
     * ---------------------------------------------------------
     */

    const {
      data: profile,
      error: profileError,
    } =
      await serviceClient
        .from("profiles")
        .select(
          "id, full_name, role, is_super_admin, account_status"
        )
        .eq(
          "id",
          user.id
        )
        .single();

    if (
      profileError ||
      !profile
    ) {
      return json(
        {
          success:
            false,
          error:
            "تعذر العثور على ملف المستخدم.",
        },
        403
      );
    }

    if (
      profile.is_super_admin !==
      true
    ) {
      return json(
        {
          success:
            false,
          error:
            "هذا الإجراء متاح للـ Super Admin فقط.",
        },
        403
      );
    }

    if (
      profile.account_status &&
      profile.account_status !==
        "active"
    ) {
      return json(
        {
          success:
            false,
          error:
            "الحساب غير نشط.",
        },
        403
      );
    }

    /*
     * ---------------------------------------------------------
     * INPUT
     * ---------------------------------------------------------
     */

    const body =
      await request.json();

    commandId =
      body?.command_id ||
      null;

    if (!commandId) {
      return json(
        {
          success:
            false,
          error:
            "command_id مطلوب.",
        },
        400
      );
    }

    /*
     * ---------------------------------------------------------
     * LOAD COMMAND
     * ---------------------------------------------------------
     */

    const {
      data: command,
      error: commandError,
    } =
      await serviceClient
        .from(
          "ai_employee_commands"
        )
        .select("*")
        .eq(
          "id",
          commandId
        )
        .single();

    if (
      commandError ||
      !command
    ) {
      return json(
        {
          success:
            false,
          error:
            "الأمر غير موجود.",
        },
        404
      );
    }

    const commandType =
      command.command_type;

    const inputData =
      command.input_data ||
      {};

    /*
     * ---------------------------------------------------------
     * COMMAND STATUS
     * ---------------------------------------------------------
     */

    if (
      command.status !==
      "running"
    ) {
      return json(
        {
          success:
            false,
          error:
            `الأمر ليس في حالة running. الحالة الحالية: ${command.status}`,
        },
        400
      );
    }

    // Only this endpoint's supported commands may be claimed here.
    if (!["read_project_files", "list_project_files", "map_project", "analyze_dependencies", "analyze_code", "suggest_changes", "edit_files", "run_build"].includes(commandType)) {
      return json({ success: false, error: "نوع الأمر غير مدعوم في هذا المسار." }, 400);
    }

    executionToken = randomUUID();
    executionUserId = user.id;
    const { data: claimed, error: claimError } = await serviceClient.rpc(
      "claim_ai_employee_execution",
      {
        p_command_id: commandId,
        p_execution_token: executionToken,
        p_user_id: user.id,
      }
    );

    if (claimError) {
      throw new Error("تعذر تأكيد حجز التنفيذ: " + claimError.message);
    }

    if (claimed !== true) {
      return json({
        success: false,
        command_id: commandId,
        error: "لم يتم حجز الأمر: قد يكون قيد التنفيذ أو تغيرت حالته. تحقق من الحالة دون إعادة التنفيذ.",
        code: "EXECUTION_NOT_CLAIMED",
      }, 409);
    }

    executionClaimed = true;

    await safeLog(
      serviceClient,
      commandId,
      "execution_request_received",
      {
        command_type:
          commandType,
      }
    );

    /*
     * ---------------------------------------------------------
     * EMPLOYEE
     * ---------------------------------------------------------
     */

    const {
      data: employee,
      error: employeeError,
    } =
      await serviceClient
        .from(
          "ai_employees"
        )
        .select("*")
        .eq(
          "id",
          command.ai_employee_id
        )
        .single();

    if (
      employeeError ||
      !employee
    ) {
      throw new Error(
        "الموظف AI غير موجود."
      );
    }

    if (
      employee.status !==
      "active"
    ) {
      throw new Error(
        "الموظف AI غير نشط."
      );
    }

    await safeLog(
      serviceClient,
      commandId,
      "employee_verified",
      {
        employee_id:
          employee.id,

        employee_name:
          employee.name,

        status:
          employee.status,
      }
    );

    /*
     * ---------------------------------------------------------
     * CAPABILITY MAP
     * ---------------------------------------------------------
     */

    const capabilityMap =
      {
        read_project_files:
          true,

        list_project_files:
          true,

        map_project:
          true,

        analyze_dependencies:
          true,

        analyze_code:
          true,

        suggest_changes:
          true,

        edit_files:
          true,

        run_build:
          true,
      };

    const requestedCapabilities =
      Array.isArray(
        command.requested_capabilities
      )
        ? command.requested_capabilities
        : [];

    const effectiveCapability =
      commandType;

    if (
      !capabilityMap[
        effectiveCapability
      ]
    ) {
      throw new Error(
        `هذا النوع من الأوامر غير مدعوم حاليًا: ${effectiveCapability}`
      );
    }

    if (
      requestedCapabilities.length >
        0 &&
      !requestedCapabilities.includes(
        effectiveCapability
      )
    ) {
      throw new Error(
        `الأمر لا يملك capability المطلوبة: ${effectiveCapability}`
      );
    }

    /*
     * ---------------------------------------------------------
     * CAPABILITY DATABASE CHECK
     * ---------------------------------------------------------
     */

    const {
      data: capability,
      error: capabilityError,
    } =
      await serviceClient
        .from(
          "ai_employee_capabilities"
        )
        .select("*")
        .eq(
          "ai_employee_id",
          employee.id
        )
        .eq(
          "capability_key",
          effectiveCapability
        )
        .maybeSingle();

    if (
      capabilityError
    ) {
      throw new Error(
        capabilityError.message ||
          "تعذر التحقق من صلاحية capability."
      );
    }

    if (
      !capability
    ) {
      throw new Error(
        `Capability غير موجودة للموظف: ${effectiveCapability}`
      );
    }

    if (
      capability.enabled !==
      true
    ) {
      throw new Error(
        `Capability غير مفعلة: ${effectiveCapability}`
      );
    }

    if (
      capability.requires_approval ===
        true &&
      command.approval_status !==
        "approved"
    ) {
      throw new Error(
        `هذا الأمر يحتاج موافقة قبل التنفيذ: ${effectiveCapability}`
      );
    }

    if (
      String(
        capability.risk_level ||
          ""
      ).toLowerCase() ===
        "critical" &&
      command.approval_status !==
        "approved"
    ) {
      throw new Error(
        "الأوامر الحرجة تحتاج موافقة Super Admin."
      );
    }

    await safeLog(
      serviceClient,
      commandId,
      "capability_verified",
      {
        capability:
          effectiveCapability,

        enabled:
          capability.enabled,

        requires_approval:
          capability.requires_approval,

        risk_level:
          capability.risk_level,

        approval_status:
          command.approval_status,
      }
    );

    // PROJECT MAP: metadata only, with a separate capability and pinned commit.
    if (commandType === "map_project") {
      const path = normalizeDirectoryPath(inputData.path);
      if (command.requires_approval === true && command.approval_status !== "approved") {
        throw new Error("خريطة المشروع تحتاج الموافقة المطلوبة للأمر.");
      }
      const head = await githubRequest(
        `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/commits/${encodeURIComponent(GITHUB_READ_BRANCH)}`,
        { method: "GET", redirect: "error", signal: AbortSignal.timeout(5000) }
      );
      if (!/^[a-f0-9]{40}$/i.test(head?.sha || "")) {
        throw new Error("تعذر تثبيت نسخة المشروع.");
      }
      const commit = head.sha;
      const treeSha = head?.commit?.tree?.sha;
      if (!/^[a-f0-9]{40}$/i.test(treeSha || "")) {
        throw new Error("تعذر تثبيت شجرة المشروع.");
      }
      const treeResponse = await githubRequest(
        `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/git/trees/${encodeURIComponent(treeSha)}?recursive=1`,
        { method: "GET", redirect: "error", signal: AbortSignal.timeout(15000) }
      );
      if (treeResponse?.sha !== treeSha) {
        throw new Error("تعذر التحقق من معرف شجرة المشروع.");
      }
      const map = mapProjectTree({ treeResponse, path, maxEntries: 500 });
      const outputData = {
        ...map, mode: "project_map", repository: `${GITHUB_OWNER}/${GITHUB_REPO}`,
        branch: GITHUB_READ_BRANCH, commit_sha: commit, snapshot_pinned: true,
        tree_sha: treeSha, requests: 2,
        github_read: true, github_write_used: false, files_modified: false,
        files_created: false, openai_used: false, runway_used: false,
        points_charged: 0, dependencies_analyzed: false,
        note: "خريطة أسماء ومسارات فقط من Commit ثابت؛ لا تتضمن محتويات الملفات.",
      };
      const resultMessage = `تم استكشاف ${path || "جذر المشروع"}: ${map.files} ملف و${map.directories} مجلد. ${map.complete ? "اكتمل الاستكشاف ضمن النطاق." : "الخريطة جزئية."}`;
      const { data: completionResult, error: completeError } = await serviceClient.rpc(
        "complete_ai_employee_command_secure", {
          p_execution_token: executionToken, p_user_id: executionUserId,
          p_command_id: commandId, p_result: resultMessage, p_output_data: outputData,
        }
      );
      if (completeError || completionResult?.success !== true) {
        throw new Error(completeError?.message || "تعذر حفظ خريطة المشروع.");
      }
      await safeLog(serviceClient, commandId, "execution_completed", {
        operation: "map_project", success: true, complete: map.complete, commit_sha: commit,
      });
      return json({ success: true, command_id: commandId, command_type: commandType, result: resultMessage, output_data: outputData });
    }

    // DEPENDENCIES: approved, bounded reads from immutable Git blobs.
    if (commandType === "analyze_dependencies") {
      if (command.approval_status !== "approved") {
        throw new Error("تحليل التبعيات يحتاج موافقة Super Admin.");
      }
      const path = normalizeDirectoryPath(inputData.path);
      const rawTarget = inputData.target_path;
      const targetPath = rawTarget == null ? null : normalizeDirectoryPath(rawTarget);
      if (rawTarget != null && (!targetPath || !/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(targetPath))) {
        throw new Error("ملف التأثير المستهدف غير صالح.");
      }
      const base = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}`;
      const head = await githubRequest(`${base}/commits/${encodeURIComponent(GITHUB_READ_BRANCH)}`, {
        method: "GET", redirect: "error", signal: AbortSignal.timeout(5000),
      });
      const commit = head?.sha;
      const treeSha = head?.commit?.tree?.sha;
      if (![commit, treeSha].every(value => typeof value === "string" && /^[a-f0-9]{40}$/i.test(value))) {
        throw new Error("تعذر تثبيت نسخة المشروع.");
      }
      const treeResponse = await githubRequest(`${base}/git/trees/${treeSha}?recursive=1`, {
        method: "GET", redirect: "error", signal: AbortSignal.timeout(10000),
      });
      if (treeResponse?.sha !== treeSha) throw new Error("تعذر التحقق من شجرة المشروع.");
      const map = mapProjectTree({ treeResponse, path: "", maxEntries: 500 });
      const scoped = mapProjectTree({ treeResponse, path, maxEntries: 500 });
      const known = new Set(map.entries.filter(e => e.type === "file").map(e => e.path));
      const paths = scoped.entries.filter(e => e.type === "file" && known.has(e.path) && /\.(js|jsx|ts|tsx|mjs|cjs)$/.test(e.path)).map(e => e.path);
      if (targetPath !== null) {
        const targetIndex = paths.indexOf(targetPath);
        if (targetIndex < 0) throw new Error("ملف التأثير غير موجود ضمن نطاق التحليل المسموح.");
        paths.splice(targetIndex, 1);
        paths.unshift(targetPath);
      }
      if (!paths.length) throw new Error("لا توجد ملفات مصدر قابلة للتحليل في النطاق.");
      const blobs = new Map(treeResponse.tree.filter(e => e?.type === "blob" && ["100644", "100755"].includes(e.mode) && known.has(e.path)).map(e => [e.path, e]));
      const permitted = new Set(paths);
      const deadline = Date.now() + 15000;
      let blobRequests = 0;
      const analysis = await analyzeProjectDependencies({
        entries: map.entries, paths, maxFiles: 10, maxBytes: 100000,
        commitSha: commit, mapCommitSha: commit, rootAlias: false, targetPath,
        readFile: async (filePath, { maxBytes, commitSha }) => {
          const item = blobs.get(filePath);
          if (commitSha !== commit || !permitted.has(filePath) || normalizeDirectoryPath(filePath) !== filePath || !item || !/^[a-f0-9]{40}$/i.test(item.sha || "") || !Number.isSafeInteger(item.size) || item.size < 0 || item.size > maxBytes) throw new Error("قراءة غير مسموحة.");
          const remaining = deadline - Date.now();
          if (remaining <= 0) throw new Error("انتهت مهلة التحليل.");
          blobRequests++;
          const blob = await githubRequest(`${base}/git/blobs/${item.sha}`, {
            method: "GET", redirect: "error", signal: AbortSignal.timeout(Math.min(5000, remaining)),
          });
          if (blob?.sha !== item.sha || blob.encoding !== "base64" || blob.size !== item.size || typeof blob.content !== "string" || blob.content.length > maxBytes * 2 + 100) throw new Error("استجابة ملف غير صالحة.");
          const bytes = Buffer.from(blob.content, "base64");
          if (bytes.length !== item.size || bytes.length > maxBytes) throw new Error("حجم الملف غير مطابق.");
          const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          assertSafeFileContent(content);
          return { path: filePath, content, commit_sha: commit };
        },
      });
      if (!analysis.scanned.length) throw new Error("لم يتم تحليل أي ملف بنجاح.");
      if (targetPath !== null && (analysis.target_path !== targetPath || !analysis.target_impact || !analysis.scanned.includes(targetPath))) {
        throw new Error("تعذر تأكيد تحليل الملف المستهدف.");
      }
      const outputData = {
        ...analysis, path, mode: "dependency_analysis", repository: `${GITHUB_OWNER}/${GITHUB_REPO}`,
        branch: GITHUB_READ_BRANCH, commit_sha: commit, tree_sha: treeSha, snapshot_pinned: true,
        impact_analysis: targetPath !== null,
        map_complete: map.complete, scope_map_complete: scoped.complete, requests: 2 + blobRequests,
        github_read: true, github_write_used: false, files_modified: false, files_created: false,
        openai_used: false, runway_used: false, points_charged: 0, dependencies_analyzed: true,
      };
      const resultMessage = `${targetPath ? `تحليل التأثير المحتمل للملف ${targetPath}. ` : ""}تم تحليل تبعيات ${analysis.scanned.length} من ${analysis.candidate_count} ملف. النتائج تقريبية وليست خريطة تبعيات كاملة.`;
      const { data: completionResult, error: completeError } = await serviceClient.rpc(
        "complete_ai_employee_command_secure", {
          p_execution_token: executionToken, p_user_id: executionUserId,
          p_command_id: commandId, p_result: resultMessage, p_output_data: outputData,
        }
      );
      if (completeError || completionResult?.success !== true) throw new Error("تعذر حفظ تحليل التبعيات.");
      await safeLog(serviceClient, commandId, "execution_completed", {
        operation: "analyze_dependencies", success: true, scanned: analysis.scanned.length, commit_sha: commit,
      });
      return json({ success: true, command_id: commandId, command_type: commandType, result: resultMessage, output_data: outputData });
    }

    // LIST PROJECT FILES: same secure claim and capability checks as other commands.
    if (commandType === "list_project_files") {
      const path = normalizeDirectoryPath(inputData.path);
      const outputData = await githubListDirectory(path);
      const resultMessage = `تم استكشاف ${path || "جذر المشروع"} وعرض ${outputData.returned_entries} عنصرًا.`;
      const { data: completionResult, error: completeError } = await serviceClient.rpc(
        "complete_ai_employee_command_secure",
        {
          p_execution_token: executionToken,
          p_user_id: executionUserId,
          p_command_id: commandId,
          p_result: resultMessage,
          p_output_data: outputData,
        }
      );
      if (completeError || completionResult?.success !== true) {
        throw new Error(completeError?.message || "تعذر إكمال استكشاف المشروع.");
      }
      await safeLog(serviceClient, commandId, "execution_completed", {
        operation: "list_project_files", success: true, returned_entries: outputData.returned_entries,
      });
      return json({ success: true, command_id: commandId, command_type: commandType, result: resultMessage, output_data: outputData });
    }

    /*
     * ---------------------------------------------------------
     * RUN BUILD
     * ---------------------------------------------------------
     */

    if (
      commandType ===
      "run_build"
    ) {
      await safeLog(
        serviceClient,
        commandId,
        "build_verification_started",
        {
          repository:
            `${GITHUB_OWNER}/${GITHUB_REPO}`,

          branch:
            GITHUB_READ_BRANCH,
        }
      );

      const requestedCommitSha =
        inputData.commit_sha ||
        null;

      const buildResult =
        await runBuildVerification(
          {
            expectedCommitSha:
              requestedCommitSha,
          }
        );

      await safeLog(
        serviceClient,
        commandId,
        "build_verification_completed",
        {
          passed:
            buildResult.passed,

          build_executed:
            buildResult.build_executed,

          build_completed:
            buildResult.build_completed,

          commit:
            buildResult.commit,

          vercel:
            buildResult.vercel ||
            null,
        }
      );

      let resultMessage;

      if (
        buildResult.passed
      ) {
        resultMessage =
          "تم التحقق من نجاح Build عبر Vercel.";
      } else if (
        buildResult.build_completed
      ) {
        resultMessage =
          "تم تنفيذ Build لكن النتيجة لم تكن ناجحة.";
      } else {
        resultMessage =
          "لم تظهر نتيجة Build النهائية من Vercel خلال فترة الانتظار، لذلك لم يتم اعتباره ناجحًا.";
      }

      const {
        data: completionResult,
        error: completeError,
      } =
        await serviceClient.rpc(
          "complete_ai_employee_command_secure",
          {
            p_execution_token: executionToken,
            p_user_id: executionUserId,
            p_command_id:
              commandId,

            p_result:
              resultMessage,

            p_output_data:
              buildResult,
          }
        );

      if (
        completeError || completionResult?.success !== true
      ) {
        throw new Error(
          completeError?.message ||
            "تعذر إكمال أمر Build."
        );
      }

      await safeLog(
        serviceClient,
        commandId,
        "execution_completed",
        {
          success:
            buildResult.passed,

          build_executed:
            buildResult.build_executed,

          build_completed:
            buildResult.build_completed,
        }
      );

      return json(
        {
          success:
            true,

          command_id:
            commandId,

          command_type:
            commandType,

          result:
            resultMessage,

          output_data:
            buildResult,
        }
      );
    }

    /*
     * ---------------------------------------------------------
     * INPUT PATH
     * ---------------------------------------------------------
     */

    const path =
      normalizePath(
        inputData.path ||
          ""
      );

    if (!path) {
      throw new Error(
        "مسار الملف غير صالح أو غير مسموح."
      );
    }

    await safeLog(
      serviceClient,
      commandId,
      "input_verified",
      {
        path,
      }
    );

    /*
     * ---------------------------------------------------------
     * READ CURRENT FILE
     * ---------------------------------------------------------
     */

    const currentFile =
      await githubReadFile(
        path
      );

    if (
      currentFile.size >
      MAX_FILE_SIZE
    ) {
      throw new Error(
        `حجم الملف أكبر من الحد المسموح: ${MAX_FILE_SIZE} bytes.`
      );
    }

    await safeLog(
      serviceClient,
      commandId,
      "github_file_read",
      {
        path,

        sha:
          currentFile.sha,

        size:
          currentFile.size,
      }
    );

    /*
     * ---------------------------------------------------------
     * READ PROJECT FILE
     * ---------------------------------------------------------
     */

    if (
      commandType ===
      "read_project_files"
    ) {
      const outputData =
        {
          path,

          sha:
            currentFile.sha,

          size:
            currentFile.size,

          content:
            currentFile.content,

          github_read:
            true,

          github_write_used:
            false,

          openai_used:
            false,

          runway_used:
            false,

          points_charged:
            0,
        };

      const resultMessage =
        `تمت قراءة الملف ${path} بنجاح.`;

      const {
        data: completionResult,
        error: completeError,
      } =
        await serviceClient.rpc(
          "complete_ai_employee_command_secure",
          {
            p_execution_token: executionToken,
            p_user_id: executionUserId,
            p_command_id:
              commandId,

            p_result:
              resultMessage,

            p_output_data:
              outputData,
          }
        );

      if (
        completeError || completionResult?.success !== true
      ) {
        throw new Error(
          completeError?.message ||
            "تعذر إكمال قراءة الملف."
        );
      }

      await safeLog(
        serviceClient,
        commandId,
        "execution_completed",
        {
          operation:
            "read_project_files",

          success:
            true,
        }
      );

      return json(
        {
          success:
            true,

          command_id:
            commandId,

          command_type:
            commandType,

          result:
            resultMessage,

          output_data:
            outputData,
        }
      );
    }

    /*
     * ---------------------------------------------------------
     * ANALYZE CODE
     * ---------------------------------------------------------
     */

    if (
      commandType ===
      "analyze_code"
    ) {
      const analysis =
        analyzeCode(
          path,
          currentFile.content
        );

      const outputData =
        {
          ...analysis,

          github_read:
            true,

          github_write_used:
            false,

          openai_used:
            false,

          runway_used:
            false,

          points_charged:
            0,
        };

      const resultMessage =
        `تم تحليل الملف ${path} بنجاح.`;

      const {
        data: completionResult,
        error: completeError,
      } =
        await serviceClient.rpc(
          "complete_ai_employee_command_secure",
          {
            p_execution_token: executionToken,
            p_user_id: executionUserId,
            p_command_id:
              commandId,

            p_result:
              resultMessage,

            p_output_data:
              outputData,
          }
        );

      if (
        completeError || completionResult?.success !== true
      ) {
        throw new Error(
          completeError?.message ||
            "تعذر إكمال تحليل الكود."
        );
      }

      await safeLog(
        serviceClient,
        commandId,
        "execution_completed",
        {
          operation:
            "analyze_code",

          success:
            true,
        }
      );

      return json(
        {
          success:
            true,

          command_id:
            commandId,

          command_type:
            commandType,

          result:
            resultMessage,

          output_data:
            outputData,
        }
      );
    }

    /*
     * ---------------------------------------------------------
     * SUGGEST CHANGES
     * ---------------------------------------------------------
     */

    if (
      commandType ===
      "suggest_changes"
    ) {
      const suggestions =
        suggestChanges(
          path,
          currentFile.content
        );

      const outputData =
        {
          ...suggestions,

          github_read:
            true,

          github_write_used:
            false,

          openai_used:
            false,

          runway_used:
            false,

          points_charged:
            0,
        };

      const resultMessage =
        `تمت مراجعة الملف ${path} واقتراح التعديلات.`;

      const {
        data: completionResult,
        error: completeError,
      } =
        await serviceClient.rpc(
          "complete_ai_employee_command_secure",
          {
            p_execution_token: executionToken,
            p_user_id: executionUserId,
            p_command_id:
              commandId,

            p_result:
              resultMessage,

            p_output_data:
              outputData,
          }
        );

      if (
        completeError || completionResult?.success !== true
      ) {
        throw new Error(
          completeError?.message ||
            "تعذر إكمال اقتراح التعديلات."
        );
      }

      await safeLog(
        serviceClient,
        commandId,
        "execution_completed",
        {
          operation:
            "suggest_changes",

          success:
            true,
        }
      );

      return json(
        {
          success:
            true,

          command_id:
            commandId,

          command_type:
            commandType,

          result:
            resultMessage,

          output_data:
            outputData,
        }
      );
    }

    /*
     * ---------------------------------------------------------
     * EDIT FILE
     * ---------------------------------------------------------
     */

    if (
      commandType ===
      "edit_files"
    ) {
      const newContent =
        typeof inputData.new_content ===
          "string"
          ? inputData.new_content
          : typeof inputData.content ===
              "string"
            ? inputData.content
            : null;

      if (
        newContent ===
        null
      ) {
        throw new Error(
          "يجب إرسال new_content أو content."
        );
      }

      const newSize =
        Buffer.byteLength(
          newContent,
          "utf8"
        );

      if (
        newSize >
        MAX_FILE_SIZE
      ) {
        throw new Error(
          `الملف الجديد أكبر من الحد المسموح: ${MAX_FILE_SIZE} bytes.`
        );
      }

      assertSafeFileContent(newContent);

      const preview =
        buildEditPreview(
          currentFile.content,
          newContent
        );

      await safeLog(
        serviceClient,
        commandId,
        "edit_preview_created",
        {
          path,

          changed:
            preview.changed,

          old_size:
            preview.old_size,

          new_size:
            preview.new_size,

          first_changed_line:
            preview.first_changed_line,
        }
      );

      /*
       * Preview فقط.
       */

      if (
        inputData.dry_run ===
          true ||
        inputData.edit_mode ===
          "preview"
      ) {
        const outputData =
          {
            ...preview,

            mode:
              "preview",

            files_modified:
              false,

            files_created:
              false,

            github_write_used:
              false,

            github_write_verified:
              false,

            deployment_triggered:
              false,

            openai_used:
              false,

            runway_used:
              false,

            points_charged:
              0,

            rollback_available:
              false,
          };

        const resultMessage =
          preview.changed
            ? `تم تجهيز Preview لتعديل ${path} بدون الكتابة إلى GitHub.`
            : `لا يوجد تغيير مطلوب في ${path}.`;

        const {
          data: completionResult,
          error: completeError,
        } =
          await serviceClient.rpc(
            "complete_ai_employee_command_secure",
            {
              p_execution_token: executionToken,
              p_user_id: executionUserId,
              p_command_id:
                commandId,

              p_result:
                resultMessage,

              p_output_data:
                outputData,
            }
          );

        if (
          completeError || completionResult?.success !== true
        ) {
          throw new Error(
            completeError?.message ||
              "تعذر إكمال Preview."
          );
        }

        await safeLog(
          serviceClient,
          commandId,
          "execution_completed",
          {
            operation:
              "edit_preview",

            success:
              true,
          }
        );

        return json(
          {
            success:
              true,

            command_id:
              commandId,

            command_type:
              commandType,

            result:
              resultMessage,

            output_data:
              outputData,
          }
        );
      }

      /*
       * الكتابة الحقيقية تحتاج موافقة.
       */

      if (
        command.approval_status !==
        "approved"
      ) {
        throw new Error(
          "لا يمكن تعديل الملف بدون موافقة Super Admin."
        );
      }

      // Fail closed: only an explicit write mode may mutate GitHub.
      if (
        inputData.edit_mode !== "write" ||
        inputData.dry_run !== false
      ) {
        throw new Error(
          "التعديل الحقيقي يحتاج edit_mode = write و dry_run = false."
        );
      }

      if (
        inputData.confirm_write !==
        true
      ) {
        throw new Error(
          "التعديل الحقيقي يحتاج confirm_write = true."
        );
      }

      /*
       * B1-ج: المرحلة 1 — سياسة البيئة قبل أي اتصال بالكتابة. الحجب يُنهي الأمر failed
       * (catch أدناه) فلا يبقى running ولا يُعاد استخدام اعتماده؛ المحاولة الجديدة تحتاج أمراً واعتماداً جديدين.
       */
      const envPolicy = evaluateEnvironmentPolicy(process.env);
      if (!envPolicy.allowed) {
        await safeLog(
          serviceClient,
          commandId,
          "github_write_blocked",
          auditFields({
            decision: "blocked",
            code: envPolicy.code,
            path,
            operation: "edit_file",
            branch: envPolicy.branch || null,
            vercelEnv: envPolicy.vercel_env,
          })
        );
        throw new GuardError(envPolicy.code, envPolicy.message);
      }
      const writeBranch = envPolicy.branch;

      // المستودع والفرع من GitHub نفسه (GET فقط): ليس الفرع الافتراضي ولا main، وموجود.
      await verifyRepoAndBranch({
        fetchJson: (url) =>
          githubRequest(url, { method: "GET", redirect: "error", signal: AbortSignal.timeout(10000) }),
        branch: writeBranch,
      });

      // الملف الأساسي يُقرأ من فرع الكتابة نفسه (لا من main).
      const baseFile = await githubReadFile(path, writeBranch);

      try {
        assertEditWriteAllowed({
          env: process.env,
          path,
          inputData,
          approvalStatus: command.approval_status,
          currentFile: baseFile,
          content: newContent,
          branch: writeBranch,
        });
      } catch (guardError) {
        await safeLog(
          serviceClient,
          commandId,
          "github_write_blocked",
          auditFields({
            decision: "blocked",
            code: guardError?.code || "guard_error",
            path,
            operation: "edit_file",
            branch: writeBranch,
            vercelEnv: envPolicy.vercel_env,
            currentSha: baseFile.sha,
          })
        );
        throw guardError;
      }

      await safeLog(
        serviceClient,
        commandId,
        "github_write_allowed",
        {
          ...auditFields({
            decision: "allowed",
            code: "ok",
            path,
            operation: "edit_file",
            branch: writeBranch,
            vercelEnv: envPolicy.vercel_env,
            currentSha: baseFile.sha,
          }),
          approval_status: command.approval_status,
          confirm_write: inputData.confirm_write,
          content_sha256: sha256Hex(newContent),
        }
      );

      /*
       * Snapshot للـ Rollback (يسجّل الفرع الفعلي ليتطابق فرع التراجع).
       */

      const rollbackSnapshot =
        {
          available:
            true,

          path,

          branch:
            writeBranch,

          previous_sha:
            baseFile.sha,

          previous_content:
            baseFile.content,

          created_at:
            new Date().toISOString(),
        };

      await safeLog(
        serviceClient,
        commandId,
        "rollback_snapshot_created",
        {
          path,

          previous_sha:
            baseFile.sha,
        }
      );

      /*
       * GitHub Write (عبر الحارس فقط).
       */

      const writeResult =
        await githubWrite({
          path,
          content: newContent,
          baseFile,
          message: `AI Employee: update ${path}`,
          branch: writeBranch,
          inputData,
          approvalStatus: command.approval_status,
        });

      await safeLog(
        serviceClient,
        commandId,
        "github_write_completed",
        {
          path,

          branch:
            writeBranch,

          commit_sha:
            writeResult?.commit?.sha ||
            null,

          content_sha:
            writeResult?.content?.sha ||
            null,
        }
      );

      /*
       * Verify بعد الكتابة (من فرع الكتابة).
       */

      const verifiedFile =
        await githubReadFile(
          path,
          writeBranch
        );

      const verified =
        verifiedFile.content ===
        newContent;

      await safeLog(
        serviceClient,
        commandId,
        "github_write_verified",
        {
          path,

          verified,

          sha:
            verifiedFile.sha,
        }
      );

      if (!verified) {
        throw new Error(
          "تمت الكتابة إلى GitHub لكن فشل التحقق من المحتوى الجديد."
        );
      }

      const outputData =
        {
          mode:
            "write",

          path,

          branch:
            writeBranch,

          files_modified:
            true,

          files_created:
            false,

          github_write_used:
            true,

          github_write_verified:
            true,

          deployment_triggered:
            false,

          openai_used:
            false,

          runway_used:
            false,

          points_charged:
            0,

          previous_sha:
            baseFile.sha,

          new_sha:
            verifiedFile.sha,

          commit_sha:
            writeResult?.commit?.sha ||
            null,

          previous_content:
            baseFile.content,

          new_content:
            newContent,

          rollback:
            rollbackSnapshot,
        };

      const resultMessage =
        `تم تعديل الملف ${path} وكتابته إلى GitHub والتحقق من المحتوى بنجاح.`;

      const {
        data: completionResult,
        error: completeError,
      } =
        await serviceClient.rpc(
          "complete_ai_employee_command_secure",
          {
            p_execution_token: executionToken,
            p_user_id: executionUserId,
            p_command_id:
              commandId,

            p_result:
              resultMessage,

            p_output_data:
              outputData,
          }
        );

      if (
        completeError || completionResult?.success !== true
      ) {
        throw new Error(
          completeError?.message ||
            "تعذر إكمال تعديل الملف."
        );
      }

      await safeLog(
        serviceClient,
        commandId,
        "execution_completed",
        {
          operation:
            "edit_files",

          success:
            true,

          github_write_used:
            true,

          github_write_verified:
            true,
        }
      );

      return json(
        {
          success:
            true,

          command_id:
            commandId,

          command_type:
            commandType,

          result:
            resultMessage,

          output_data:
            outputData,
        }
      );
    }

    throw new Error(
      `الأمر غير مدعوم: ${commandType}`
    );
  } catch (error) {
    const message =
      error?.message ||
      "حدث خطأ غير معروف أثناء تنفيذ الأمر.";

    if (
      commandId && executionClaimed
    ) {
      await markFailed(
        serviceClient,
        commandId,
        executionToken,
        executionUserId,
        message
      );
    }

    if (error instanceof GuardError) {
      return json(
        {
          success: false,
          command_id: commandId,
          error: message,
          code: error.code,
          github_write_used: false,
        },
        403
      );
    }

    return json(
      {
        success:
          false,

        command_id:
          commandId,

        error:
          message,
      },
      500
    );
  }
}

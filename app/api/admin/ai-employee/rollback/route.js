import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import {
  PINNED_REPO,
  GuardError,
  evaluateEnvironmentPolicy,
  assertPathAllowed,
  assertApprovalBinding,
  assertRollbackContextBinding,
  assertBranchContinuity,
  assertSnapshotIntegrity,
  assertShaPrecondition,
  assertWriteAllowed,
  verifyRepoAndBranch,
  auditFields,
} from "../../../../../lib/ai-employee/github-write-guard";

export const runtime = "nodejs";

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL;

const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY;

const GITHUB_TOKEN =
  process.env.GITHUB_TOKEN;

/* B1-ج: المستودع مثبّت في الكود (لا قيم افتراضية من env). الفرع يأتي فقط من سياسة الحارس بعد التحقق. */
const GITHUB_OWNER = PINNED_REPO.owner;
const GITHUB_REPO = PINNED_REPO.repo;

const MAX_FILE_SIZE = 500000;

function json(data, status = 200) {
  return NextResponse.json(data, {
    status,
  });
}

function normalizePath(filePath) {
  if (
    typeof filePath !== "string" ||
    !filePath.trim()
  ) {
    throw new Error(
      "مسار الملف غير صالح."
    );
  }

  const normalized = filePath
    .trim()
    .replace(/^\/+/, "");

  if (
    !normalized ||
    normalized.includes("..") ||
    normalized.includes("\\") ||
    normalized.startsWith(".git/") ||
    normalized === ".git" ||
    normalized.startsWith(".env") ||
    normalized.startsWith(".vercel/") ||
    normalized.startsWith("node_modules/") ||
    normalized.includes("/node_modules/")
  ) {
    throw new Error(
      "مسار الملف غير مسموح."
    );
  }

  return normalized;
}

function validateContent(content) {
  if (typeof content !== "string") {
    throw new Error(
      "محتوى الملف غير صالح."
    );
  }

  if (
    Buffer.byteLength(content, "utf8") >
    MAX_FILE_SIZE
  ) {
    throw new Error(
      "حجم الملف أكبر من الحد المسموح."
    );
  }
}

function githubHeaders() {
  if (!GITHUB_TOKEN) {
    throw new Error(
      "GITHUB_TOKEN غير موجود."
    );
  }

  return {
    Authorization:
      `Bearer ${GITHUB_TOKEN}`,
    Accept:
      "application/vnd.github+json",
    "X-GitHub-Api-Version":
      "2022-11-28",
  };
}

async function githubRequest(
  url,
  options = {}
) {
  const { writeApproved, ...fetchOptions } = options;
  const method = String(fetchOptions.method || "GET").toUpperCase();
  /* التوكن لا يُرسل إلا إلى api.github.com/repos/<المستودع المثبّت> */
  const allowedPrefix = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}`;
  if (
    typeof url !== "string" ||
    !(url === allowedPrefix || url.startsWith(`${allowedPrefix}/`))
  ) {
    throw new GuardError("url_not_allowed", "وجهة GitHub غير مسموحة.");
  }
  /* أي طلب غير GET يمر فقط من الدالتين المحميتين بالحارس */
  if (method !== "GET" && writeApproved !== true) {
    throw new GuardError("write_not_authorized", "طلب كتابة على GitHub بدون تفويض الحارس.");
  }
  const response = await fetch(
    url,
    {
      ...fetchOptions,
      redirect: "error",
      headers: {
        ...githubHeaders(),
        ...(fetchOptions.headers || {}),
      },
      cache: "no-store",
    }
  );

  const text =
    await response.text();

  let data = null;

  try {
    data = text
      ? JSON.parse(text)
      : null;
  } catch {
    data = {
      raw: text,
    };
  }

  if (!response.ok) {
    throw new Error(
      data?.message ||
        `GitHub API ${response.status}`
    );
  }

  return data;
}

async function githubGetFile(
  path,
  branch
) {
  const encodedPath = path
    .split("/")
    .map(
      encodeURIComponent
    )
    .join("/");

  const url =
    `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${encodedPath}?ref=${encodeURIComponent(
      branch
    )}`;

  try {
    const data =
      await githubRequest(
        url,
        {
          method: "GET",
        }
      );

    if (
      !data ||
      Array.isArray(data) ||
      typeof data.content !== "string"
    ) {
      throw new Error(
        "GitHub لم يرجع محتوى الملف."
      );
    }

    const content =
      Buffer.from(
        data.content.replace(/\n/g, ""),
        "base64"
      ).toString("utf8");

    return {
      exists: true,
      path,
      sha: data.sha || null,
      content,
      size:
        Buffer.byteLength(
          content,
          "utf8"
        ),
    };
  } catch (error) {
    const message =
      error?.message || "";

    if (
      message.includes("Not Found") ||
      message.includes("404")
    ) {
      return {
        exists: false,
        path,
        sha: null,
        content: null,
        size: 0,
      };
    }

    throw error;
  }
}

/* دفاع بالعمق: يُعاد التقييم الكامل داخل دالتي الكتابة قبل أي fetch. */
function authorizeWrite({ guard, path, sha, branch }) {
  const { policy, path: okPath } = assertWriteAllowed({
    env: process.env,
    ...guard,
    path,
  });
  if (policy.branch !== branch) {
    throw new GuardError("branch_mismatch", "الفرع المطلوب لا يطابق الفرع المصرّح به.");
  }
  if (okPath !== path || sha !== guard.currentFile?.sha) {
    throw new GuardError("sha_mismatch", "SHA الكتابة لا يطابق SHA الملف المتحقَّق منه.");
  }
}
async function githubPutFile({
  path,
  content,
  sha,
  message,
  branch,
  guard,
}) {
  authorizeWrite({ guard, path, sha, branch });
  validateContent(content);

  const encodedPath = path
    .split("/")
    .map(
      encodeURIComponent
    )
    .join("/");

  const url =
    `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${encodedPath}`;

  const body = {
    message,
    content:
      Buffer.from(
        content,
        "utf8"
      ).toString("base64"),
    branch,
    sha,
  };

  return githubRequest(
    url,
    {
      method: "PUT",
      writeApproved: true,
      headers: {
        "Content-Type":
          "application/json",
      },
      body:
        JSON.stringify(body),
    }
  );
}

async function githubDeleteFile({
  path,
  sha,
  message,
  branch,
  guard,
}) {
  if (!sha) {
    throw new Error(
      "لا يمكن حذف الملف بدون SHA الحالي."
    );
  }
  authorizeWrite({ guard, path, sha, branch });

  const encodedPath = path
    .split("/")
    .map(
      encodeURIComponent
    )
    .join("/");

  const url =
    `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${encodedPath}`;

  return githubRequest(
    url,
    {
      method: "DELETE",
      writeApproved: true,
      headers: {
        "Content-Type":
          "application/json",
      },
      body: JSON.stringify({
        message,
        sha,
        branch,
      }),
    }
  );
}

async function safeLog(
  serviceClient,
  commandId,
  event,
  data = {}
) {
  try {
    const {
      data: command,
      error,
    } = await serviceClient
      .from("ai_employee_commands")
      .select("execution_log")
      .eq("id", commandId)
      .single();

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
        actor:
          "ai_employee",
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
  } catch {
    // لا نوقف Rollback بسبب فشل التسجيل.
  }
}

async function verifyExecutionLock(serviceClient, commandId, executionToken, userId, stage, expectedStatus = "running") {
  const { data: row, error } = await serviceClient
    .from("ai_employee_commands")
    .select("id,status,execution_token,execution_locked_at,execution_locked_by")
    .eq("id", commandId)
    .single();

  const valid = !error && row?.status === expectedStatus &&
    row?.execution_token === executionToken &&
    row?.execution_locked_by === userId && Boolean(row?.execution_locked_at);

  console.info("rollback_execution_lock_check", {
    command_id: commandId, stage, valid,
    status: row?.status || null,
    token_present: Boolean(row?.execution_token),
    token_matches: row?.execution_token === executionToken,
    owner_matches: row?.execution_locked_by === userId,
    locked_at: row?.execution_locked_at || null,
    error: error?.message || null,
  });

  await safeLog(serviceClient, commandId, "rollback_execution_lock_check", {
    stage, valid, status: row?.status || null,
    token_present: Boolean(row?.execution_token),
    token_matches: row?.execution_token === executionToken,
    owner_matches: row?.execution_locked_by === userId,
    locked_at: row?.execution_locked_at || null,
    error: error?.message || null,
  });

  if (!valid) {
    throw new Error(`تعذر التحقق من قفل Rollback (${stage}). لا تعِد التنفيذ قبل مراجعة حالة GitHub والأمر.`);
  }
}

async function markCommandFailed(
  serviceClient,
  commandId,
  message,
  executionToken,
  executionUserId
) {
  try {
    const { data, error } = await serviceClient.rpc(
      "fail_ai_employee_command_secure",
      {
        p_command_id: commandId,
        p_execution_token: executionToken,
        p_user_id: executionUserId,
        p_error_message: message,
      }
    );
    if (error || data?.success !== true) {
      console.error("Secure rollback failure recording rejected:", error?.message || "Unknown result");
    }
  } catch (error) {
    console.error("Secure rollback failure recording failed:", error?.message);
  }
}

async function getAuthenticatedClient() {
  const cookieStore =
    await cookies();

  return createServerClient(
    SUPABASE_URL,
    process.env
      .NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env
        .NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
      process.env
        .NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },

        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(
              ({
                name,
                value,
                options,
              }) => {
                cookieStore.set(
                  name,
                  value,
                  options
                );
              }
            );
          } catch {
            // تجاهل أخطاء كتابة الكوكيز.
          }
        },
      },
    }
  );
}

function getTargetCommandId(
  body,
  command
) {
  const fromBody =
    typeof body?.target_command_id ===
    "string"
      ? body.target_command_id.trim()
      : "";

  if (fromBody) {
    return fromBody;
  }

  const fromInput =
    typeof command?.input_data
      ?.target_command_id ===
    "string"
      ? command.input_data
          .target_command_id
          .trim()
      : "";

  if (fromInput) {
    return fromInput;
  }

  return "";
}

export async function POST(
  request
) {
  let commandId = null;

  let serviceClient = null;
  let executionClaimed = false;
  let executionToken = null;
  let executionUserId = null;
  let githubMutationAttempted = false;
  let writeBranch = null;

  try {
    if (!SUPABASE_URL) {
      return json(
        {
          success: false,
          error:
            "NEXT_PUBLIC_SUPABASE_URL غير موجود.",
        },
        500
      );
    }

    if (!SUPABASE_SERVICE_ROLE_KEY) {
      return json(
        {
          success: false,
          error:
            "SUPABASE_SERVICE_ROLE_KEY غير موجود.",
        },
        500
      );
    }

    if (!GITHUB_TOKEN) {
      return json(
        {
          success: false,
          error:
            "GITHUB_TOKEN غير موجود.",
        },
        500
      );
    }

    /*
     * -------------------------------------------------------
     * SERVICE CLIENT
     * -------------------------------------------------------
     */

    serviceClient =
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

    /*
     * -------------------------------------------------------
     * AUTHENTICATION
     * -------------------------------------------------------
     */

    const authenticatedClient =
      await getAuthenticatedClient();

    const {
      data: {
        user,
      },
      error: authError,
    } =
      await authenticatedClient.auth.getUser();

    if (
      authError ||
      !user
    ) {
      return json(
        {
          success: false,
          error:
            "يجب تسجيل الدخول أولاً.",
        },
        401
      );
    }

    /*
     * -------------------------------------------------------
     * SUPER ADMIN
     * -------------------------------------------------------
     */

    const {
      data: profile,
      error: profileError,
    } =
      await serviceClient
        .from("profiles")
        .select(
          "id,is_super_admin,account_status"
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
          success: false,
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
          success: false,
          error:
            "Rollback متاح للـ Super Admin فقط.",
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
          success: false,
          error:
            "الحساب غير نشط.",
        },
        403
      );
    }

    /*
     * -------------------------------------------------------
     * INPUT
     * -------------------------------------------------------
     */

    const body =
      await request.json();

    commandId =
      typeof body?.command_id ===
      "string"
        ? body.command_id.trim()
        : "";

    if (!commandId) {
      return json(
        {
          success: false,
          error:
            "command_id مطلوب.",
        },
        400
      );
    }

    /*
     * -------------------------------------------------------
     * LOAD EXISTING ROLLBACK COMMAND
     *
     * مهم:
     * لا ننشئ أمر Rollback جديد هنا.
     * نستخدم الأمر الذي أنشأه page.js بالفعل.
     * -------------------------------------------------------
     */

    const {
      data: rollbackCommand,
      error: rollbackCommandError,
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
      rollbackCommandError ||
      !rollbackCommand
    ) {
      return json(
        {
          success: false,
          error:
            "أمر Rollback غير موجود.",
          details:
            rollbackCommandError?.message ||
            null,
        },
        404
      );
    }

    if (
      rollbackCommand.command_type !==
      "rollback"
    ) {
      return json(
        {
          success: false,
          error:
            "الأمر المحدد ليس من نوع Rollback.",
        },
        400
      );
    }

    if (
      rollbackCommand.status !==
      "running"
    ) {
      return json(
        {
          success: false,
          error:
            `أمر Rollback ليس في حالة running. الحالة الحالية: ${rollbackCommand.status}`,
        },
        400
      );
    }

    /* B1-ج: الاعتماد إلزامي دائماً لأي كتابة على GitHub، بصرف النظر عن requires_approval. */
    if (rollbackCommand.approval_status !== "approved") {
      return json(
        {
          success: false,
          error:
            "لا يمكن تنفيذ Rollback قبل اعتماد الأمر من Super Admin.",
        },
        403
      );
    }

    executionUserId = user.id;
    executionToken = randomUUID();
    const { data: claimed, error: claimError } =
      await serviceClient.rpc("claim_ai_employee_execution", {
        p_command_id: commandId,
        p_execution_token: executionToken,
        p_user_id: user.id,
      });

    if (claimError) {
      throw new Error(claimError.message || "تعذر حجز قفل التنفيذ.");
    }

    if (claimed !== true) {
      return json({
        success: false,
        command_id: commandId,
        error: "تم حجز تنفيذ الأمر مسبقًا أو لم يعد في حالة running.",
      }, 409);
    }

    executionClaimed = true;
    await verifyExecutionLock(serviceClient, commandId, executionToken, user.id, "after_claim");

    /*
     * B1-ج: الحجب بعد الحجز يُنهي الأمر بـ failed عبر المسار الآمن (لا يبقى عالقاً في running،
     * ولا يمكن إعادة استخدام الاعتماد القديم: الأمر الجديد يحتاج اعتماداً جديداً).
     * هذه المرحلة بلا أي اتصال بـ GitHub.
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
          branch: envPolicy.branch || null,
          vercelEnv: envPolicy.vercel_env,
        })
      );
      throw new GuardError(envPolicy.code, envPolicy.message);
    }
    writeBranch = envPolicy.branch;

    const storedTargetCommandId =
      typeof rollbackCommand.input_data?.target_command_id === "string"
        ? rollbackCommand.input_data.target_command_id.trim()
        : "";
    const bodyTargetCommandId = getTargetCommandId(body, { input_data: {} });
    if (
      !storedTargetCommandId ||
      (bodyTargetCommandId && bodyTargetCommandId !== storedTargetCommandId)
    ) {
      throw new GuardError(
        "approval_binding_target",
        "الأمر المعتمد لا يحدد الأمر المستهدف أو لا يطابق الطلب."
      );
    }
    const targetCommandId = storedTargetCommandId;

    /*
     * -------------------------------------------------------
     * VERIFY TARGET ID AGAINST COMMAND
     * -------------------------------------------------------
     */

    const commandInput =
      rollbackCommand.input_data ||
      {};

    const storedTargetId =
      typeof commandInput.target_command_id ===
      "string"
        ? commandInput.target_command_id.trim()
        : "";

    if (
      storedTargetId &&
      storedTargetId !==
        targetCommandId
    ) {
      throw new Error(
        "الأمر المستهدف للـ Rollback لا يطابق البيانات المحفوظة داخل الأمر."
      );
    }

    if (
      targetCommandId ===
      commandId
    ) {
      throw new Error(
        "لا يمكن تنفيذ Rollback على نفس أمر Rollback."
      );
    }

    await safeLog(
      serviceClient,
      commandId,
      "rollback_request_received",
      {
        command_id:
          commandId,
        target_command_id:
          targetCommandId,
      }
    );

    /*
     * -------------------------------------------------------
     * LOAD TARGET COMMAND
     * -------------------------------------------------------
     */

    const {
      data: targetCommand,
      error: targetCommandError,
    } =
      await serviceClient
        .from(
          "ai_employee_commands"
        )
        .select("*")
        .eq(
          "id",
          targetCommandId
        )
        .single();

    if (
      targetCommandError ||
      !targetCommand
    ) {
      throw new Error(
        "الأمر المطلوب عمل Rollback له غير موجود."
      );
    }

    if (
      targetCommand.status !==
      "completed"
    ) {
      throw new Error(
        "لا يمكن تنفيذ Rollback إلا على أمر مكتمل."
      );
    }

    if (
      targetCommand.command_type !==
        "edit_files" &&
      targetCommand.command_type !==
        "rollback"
    ) {
      throw new Error(
        "الأمر المستهدف لا يدعم Rollback."
      );
    }

    if (
      targetCommand.ai_employee_id !==
      rollbackCommand.ai_employee_id
    ) {
      throw new Error(
        "الأمر المستهدف لا يتبع لنفس موظف AI."
      );
    }

    /*
     * -------------------------------------------------------
     * ROLLBACK SNAPSHOT
     * -------------------------------------------------------
     */

    const rollbackData =
      targetCommand.output_data
        ?.rollback;

    if (
      !rollbackData ||
      rollbackData.available !==
        true
    ) {
      throw new Error(
        "الأمر المستهدف لا يحتوي على Rollback Snapshot صالح."
      );
    }

    const filePath =
      normalizePath(
        rollbackData.path
      );

    const previousExists =
      rollbackData.previous_exists !==
      false;
    const writeOperation = previousExists ? "restore_file" : "delete_file";
    /* B1-ج: قائمة سماح المسارات (بعد التطبيع) + ربط الاعتماد بالأمر والملف والعملية */
    assertPathAllowed(filePath);
    assertApprovalBinding({
      rollbackCommand,
      targetCommandId,
      snapshotPath: filePath,
      operation: writeOperation,
    });
    /* B1-ج: التراجع على الفرع نفسه الذي نُفّذ عليه الأمر الأصلي فقط، وسلامة الـ snapshot. */
    assertBranchContinuity({
      originalBranch:
        (typeof rollbackData.branch === "string" && rollbackData.branch) ||
        (typeof targetCommand.output_data?.branch === "string" && targetCommand.output_data.branch) ||
        null,
      writeBranch,
    });
    assertSnapshotIntegrity({
      previousExists,
      previousContent: rollbackData.previous_content,
      previousSha: rollbackData.previous_sha,
    });

    const previousContent =
      typeof rollbackData.previous_content ===
      "string"
        ? rollbackData.previous_content
        : null;

    if (
      previousExists &&
      previousContent ===
        null
    ) {
      throw new Error(
        "Rollback غير ممكن: المحتوى السابق للملف غير موجود في Snapshot."
      );
    }

    /*
     * -------------------------------------------------------
     * CURRENT GITHUB FILE
     * -------------------------------------------------------
     */

    await safeLog(
      serviceClient,
      commandId,
      "rollback_target_verified",
      {
        target_command_id:
          targetCommandId,
        path:
          filePath,
      }
    );

    await verifyRepoAndBranch({
      fetchJson: (url) => githubRequest(url, { method: "GET" }),
      branch: writeBranch,
    });
    const currentFile =
      await githubGetFile(
        filePath,
        writeBranch
      );

    /* اعتماد Rollback يشمل المستودع والفرع والملف والأمر المستهدف والعملية وSHA الحالي وبصمة النسخة المسترجعة */
    assertRollbackContextBinding({
      inputData: rollbackCommand.input_data,
      path: filePath,
      branch: writeBranch,
      targetCommandId,
      operation: writeOperation,
      currentSha: currentFile.sha,
      previousContent,
    });

    /*
     * -------------------------------------------------------
     * SAFETY CHECK
     *
     * الملف الحالي يجب أن يكون هو الملف الذي
     * نتج عن الأمر الأصلي.
     * -------------------------------------------------------
     */

    const expectedCurrentSha =
      targetCommand.output_data?.new_sha ||
      rollbackData.created_sha ||
      rollbackData.after_sha ||
      rollbackData.current_sha ||
      null;

    if (
      expectedCurrentSha
    ) {
      if (
        !currentFile.exists
      ) {
        throw new Error(
          "تم إيقاف Rollback: الملف الحالي غير موجود في GitHub."
        );
      }

      if (
        currentFile.sha !==
        expectedCurrentSha
      ) {
        throw new Error(
          "تم إيقاف Rollback لحماية الملف: الملف الحالي تغيّر بعد تنفيذ الأمر الأصلي."
        );
      }
    }

    /*
     * -------------------------------------------------------
     * CONTENT SAFETY CHECK
     *
     * إذا لم يوجد SHA في Snapshot، نستخدم
     * المحتوى الجديد المحفوظ للتأكد من أن
     * الملف لم يتغير.
     * -------------------------------------------------------
     */

    const expectedCurrentContent =
      typeof rollbackData.new_content ===
      "string"
        ? rollbackData.new_content
        : typeof targetCommand.output_data
            ?.new_content ===
          "string"
        ? targetCommand.output_data
            .new_content
        : null;

    if (!expectedCurrentSha && expectedCurrentContent === null) {
      throw new Error(
        "تم إيقاف Rollback: لا توجد بيانات كافية للتحقق من أن الملف لم يتغير بعد التعديل الأصلي."
      );
    }

    if (
      !expectedCurrentSha &&
      expectedCurrentContent !==
        null
    ) {
      if (
        !currentFile.exists
      ) {
        throw new Error(
          "تم إيقاف Rollback: الملف الحالي غير موجود."
        );
      }

      if (
        currentFile.content !==
        expectedCurrentContent
      ) {
        throw new Error(
          "تم إيقاف Rollback لحماية الملف: محتوى الملف تغيّر بعد تنفيذ الأمر الأصلي."
        );
      }
    }

    await safeLog(
      serviceClient,
      commandId,
      "rollback_safety_check_passed",
      {
        path:
          filePath,
        current_sha:
          currentFile.sha,
        expected_sha:
          expectedCurrentSha,
      }
    );

    /*
     * -------------------------------------------------------
     * EXECUTE ROLLBACK
     * -------------------------------------------------------
     */

    await verifyExecutionLock(serviceClient, commandId, executionToken, user.id, "before_github_write");

    const writeGuard = {
      operation: writeOperation,
      currentFile,
      expectedSha: expectedCurrentSha,
      expectedContent: expectedCurrentContent,
      rollbackCommand,
      targetCommandId,
    };
    const needsWrite = previousExists || currentFile.exists;
    if (needsWrite) {
      try {
        assertWriteAllowed({
          env: process.env,
          ...writeGuard,
          path: filePath,
        });
      } catch (guardError) {
        await safeLog(
          serviceClient,
          commandId,
          "github_write_blocked",
          auditFields({
            decision: "blocked",
            code: guardError?.code || "guard_error",
            path: filePath,
            operation: writeOperation,
            branch: writeBranch,
            vercelEnv: envPolicy.vercel_env,
            targetCommandId,
            currentSha: currentFile?.sha,
          })
        );
        throw guardError;
      }
      await safeLog(
        serviceClient,
        commandId,
        "github_write_allowed",
        auditFields({
          decision: "allowed",
          code: "all_checks_passed",
          path: filePath,
          operation: writeOperation,
          branch: writeBranch,
          vercelEnv: envPolicy.vercel_env,
          targetCommandId,
          currentSha: currentFile?.sha,
        })
      );
    }
    let writeResult =
      null;

    let deleteResult =
      null;

    let operation =
      null;

    if (
      previousExists
    ) {
      if (
        !currentFile.exists
      ) {
        throw new Error(
          "الملف السابق موجود حسب Snapshot، لكن الملف الحالي غير موجود في GitHub."
        );
      }

      githubMutationAttempted = true;
      writeResult =
        await githubPutFile({
          path:
            filePath,
          content:
            previousContent,
          sha:
            currentFile.sha,
          message:
            `AI Employee: rollback ${filePath}`,
          branch: writeBranch,
          guard: writeGuard,
        });

      operation =
        "restore_file";

      await safeLog(
        serviceClient,
        commandId,
        "github_rollback_write_completed",
        {
          path:
            filePath,
          commit_sha:
            writeResult?.commit?.sha ||
            null,
          content_sha:
            writeResult?.content?.sha ||
            null,
        }
      );
    } else {
      if (
        currentFile.exists
      ) {
        githubMutationAttempted = true;
        deleteResult =
          await githubDeleteFile({
            path:
              filePath,
            sha:
              currentFile.sha,
            message:
              `AI Employee: rollback delete ${filePath}`,
            branch: writeBranch,
            guard: writeGuard,
          });
      }

      operation =
        "delete_file";

      await safeLog(
        serviceClient,
        commandId,
        "github_rollback_delete_completed",
        {
          path:
            filePath,
          deleted:
            currentFile.exists,
        }
      );
    }

    /*
     * -------------------------------------------------------
     * VERIFY ROLLBACK
     * -------------------------------------------------------
     */

    const verifiedFile =
      await githubGetFile(
        filePath,
        writeBranch
      );

    let verified =
      false;

    if (
      previousExists
    ) {
      verified =
        verifiedFile.exists ===
          true &&
        verifiedFile.content ===
          previousContent;
    } else {
      verified =
        verifiedFile.exists ===
        false;
    }

    await safeLog(
      serviceClient,
      commandId,
      "rollback_verified",
      {
        path:
          filePath,
        verified,
        operation,
        sha:
          verifiedFile.sha ||
          null,
      }
    );

    if (!verified) {
      throw new Error(
        "تم تنفيذ Rollback في GitHub لكن فشل التحقق من النتيجة."
      );
    }

    /*
     * -------------------------------------------------------
     * COMPLETE COMMAND
     * -------------------------------------------------------
     */

    const outputData = {
      mode:
        "rollback",

      operation,

      target_command_id:
        targetCommandId,

      path:
        filePath,

      branch:
        writeBranch,
      rollback_verified:
        true,

      github_write_used:
        previousExists
          ? true
          : false,

      github_delete_used:
        previousExists
          ? false
          : true,

      previous_exists:
        previousExists,

      previous_sha:
        rollbackData.previous_sha ||
        null,

      restored_sha:
        verifiedFile.sha ||
        null,

      original_command_sha:
        expectedCurrentSha,

      commit_sha:
        writeResult?.commit?.sha ||
        deleteResult?.commit?.sha ||
        null,

      points_charged:
        0,

      estimated_cost_usd:
        0,

      safety: {
        files_modified:
          previousExists,

        files_deleted:
          !previousExists,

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

      completed_at:
        new Date().toISOString(),
    };

    await verifyExecutionLock(serviceClient, commandId, executionToken, user.id, "before_complete");

    const resultMessage =
      previousExists
        ? `تم Rollback للملف ${filePath} بنجاح واستعادة النسخة السابقة والتحقق منها على GitHub.`
        : `تم Rollback للملف ${filePath} بنجاح وحذف الملف الذي أنشأه الأمر السابق والتحقق من GitHub.`;

    const {
      data: completeData,
      error: completeError,
    } =
      await serviceClient.rpc(
        "complete_ai_employee_command_secure",
        {
          p_command_id:
            commandId,

          p_execution_token: executionToken,
          p_user_id: executionUserId,

          p_result:
            resultMessage,

          p_output_data:
            outputData,
        }
      );

    if (
      completeError || completeData?.success !== true
    ) {
      throw new Error(
        completeError?.message ||
          "تم تنفيذ Rollback لكن تعذر تحديث حالة الأمر."
      );
    }

    await verifyExecutionLock(serviceClient, commandId, executionToken, user.id, "after_complete", "completed");

    await safeLog(
      serviceClient,
      commandId,
      "execution_completed",
      {
        operation:
          "rollback",

        target_command_id:
          targetCommandId,

        path:
          filePath,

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
          "rollback",

        target_command_id:
          targetCommandId,

        result:
          resultMessage,

        output_data:
          outputData,
      },
      200
    );
  } catch (error) {
    const message =
      error?.message ||
      "حدث خطأ غير متوقع أثناء تنفيذ Rollback.";

    console.error(
      "AI Employee Rollback Error:",
      error
    );

    if (
      serviceClient &&
      commandId &&
      executionClaimed &&
      !githubMutationAttempted
    ) {
      await markCommandFailed(
        serviceClient,
        commandId,
        message,
        executionToken,
        executionUserId
      );
    }

    if (githubMutationAttempted) {
      console.error("Rollback requires reconciliation before retry:", commandId);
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
          githubMutationAttempted
            ? `${message} — تحقق من GitHub وحالة الأمر قبل أي إعادة تنفيذ.`
            : message,
      },
      500
    );
  }
}

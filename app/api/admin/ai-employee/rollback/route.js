import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { createHash } from "crypto";

export const runtime = "nodejs";

/*
 * =========================================================
 * ENV
 * =========================================================
 */

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL;

const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY;

const GITHUB_TOKEN =
  process.env.GITHUB_TOKEN;

const GITHUB_OWNER =
  process.env.GITHUB_OWNER || "suqaiapp-creator";

const GITHUB_REPO =
  process.env.GITHUB_REPO || "suq-ai";

const GITHUB_BRANCH =
  process.env.GITHUB_BRANCH || "main";

const MAX_FILE_SIZE = 500000;

/*
 * =========================================================
 * HELPERS
 * =========================================================
 */

function json(data, status = 200) {
  return NextResponse.json(data, {
    status,
  });
}

function getGitBlobSha(content) {
  const buffer = Buffer.from(
    content,
    "utf8"
  );

  const header = Buffer.from(
    `blob ${buffer.length}\0`,
    "utf8"
  );

  return createHash("sha1")
    .update(Buffer.concat([header, buffer]))
    .digest("hex");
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

  let normalized = filePath
    .trim()
    .replace(/^\/+/, "");

  if (
    normalized.includes("..") ||
    normalized.includes("\\")
  ) {
    throw new Error(
      "مسار الملف غير مسموح."
    );
  }

  if (
    normalized.startsWith(".git/") ||
    normalized === ".git"
  ) {
    throw new Error(
      "الوصول إلى مجلد Git غير مسموح."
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
  return {
    Authorization: `Bearer ${GITHUB_TOKEN}`,
    Accept:
      "application/vnd.github+json",
    "X-GitHub-Api-Version":
      "2022-11-28",
  };
}

async function githubGetFile(
  path,
  ref = GITHUB_BRANCH
) {
  const response = await fetch(
    `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${encodeURIComponent(
      path
    )}?ref=${encodeURIComponent(ref)}`,
    {
      method: "GET",
      headers: githubHeaders(),
      cache: "no-store",
    }
  );

  const text = await response.text();

  let data = null;

  try {
    data = JSON.parse(text);
  } catch {
    data = {
      raw: text,
    };
  }

  if (!response.ok) {
    throw new Error(
      data?.message ||
        `GitHub GET failed: ${response.status}`
    );
  }

  return data;
}

async function githubPutFile({
  path,
  content,
  message,
  sha,
  branch = GITHUB_BRANCH,
}) {
  validateContent(content);

  const body = {
    message,
    content: Buffer.from(
      content,
      "utf8"
    ).toString("base64"),
    branch,
  };

  if (sha) {
    body.sha = sha;
  }

  const response = await fetch(
    `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${encodeURIComponent(
      path
    )}`,
    {
      method: "PUT",
      headers: {
        ...githubHeaders(),
        "Content-Type":
          "application/json",
      },
      body: JSON.stringify(body),
    }
  );

  const text = await response.text();

  let data = null;

  try {
    data = JSON.parse(text);
  } catch {
    data = {
      raw: text,
    };
  }

  if (!response.ok) {
    throw new Error(
      data?.message ||
        `GitHub PUT failed: ${response.status}`
    );
  }

  return data;
}

async function githubDeleteFile({
  path,
  message,
  sha,
  branch = GITHUB_BRANCH,
}) {
  if (!sha) {
    throw new Error(
      "لا يمكن حذف الملف بدون SHA."
    );
  }

  const response = await fetch(
    `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${encodeURIComponent(
      path
    )}`,
    {
      method: "DELETE",
      headers: {
        ...githubHeaders(),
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

  const text = await response.text();

  let data = null;

  try {
    data = JSON.parse(text);
  } catch {
    data = {
      raw: text,
    };
  }

  if (!response.ok) {
    throw new Error(
      data?.message ||
        `GitHub DELETE failed: ${response.status}`
    );
  }

  return data;
}

async function getCurrentGitHubFile(
  path
) {
  try {
    const data =
      await githubGetFile(
        path,
        GITHUB_BRANCH
      );

    if (
      !data ||
      Array.isArray(data)
    ) {
      return null;
    }

    if (
      typeof data.content !==
      "string"
    ) {
      return null;
    }

    const content = Buffer.from(
      data.content.replace(/\n/g, ""),
      "base64"
    ).toString("utf8");

    return {
      path,
      sha: data.sha || null,
      content,
      size: Buffer.byteLength(
        content,
        "utf8"
      ),
      exists: true,
    };
  } catch (error) {
    const message =
      error?.message || "";

    if (
      message.includes(
        "Not Found"
      )
    ) {
      return {
        path,
        sha: null,
        content: null,
        size: 0,
        exists: false,
      };
    }

    throw error;
  }
}

function ensureRollbackAvailable(
  rollbackData
) {
  if (
    !rollbackData ||
    typeof rollbackData !==
      "object"
  ) {
    throw new Error(
      "بيانات Rollback غير موجودة."
    );
  }

  if (
    rollbackData.available !==
    true
  ) {
    throw new Error(
      "Rollback غير متاح لهذا الأمر."
    );
  }

  if (
    !rollbackData.path ||
    typeof rollbackData.path !==
      "string"
  ) {
    throw new Error(
      "مسار ملف Rollback غير موجود."
    );
  }

  return rollbackData;
}

/*
 * =========================================================
 * POST
 * =========================================================
 */

export async function POST(request) {
  try {
    /*
     * -------------------------------------------------------
     * Basic ENV validation
     * -------------------------------------------------------
     */

    if (!SUPABASE_URL) {
      return json(
        {
          error:
            "NEXT_PUBLIC_SUPABASE_URL غير موجود.",
        },
        500
      );
    }

    if (!SUPABASE_SERVICE_ROLE_KEY) {
      return json(
        {
          error:
            "SUPABASE_SERVICE_ROLE_KEY غير موجود.",
        },
        500
      );
    }

    if (!GITHUB_TOKEN) {
      return json(
        {
          error:
            "GITHUB_TOKEN غير موجود.",
        },
        500
      );
    }

    /*
     * -------------------------------------------------------
     * Read request
     * -------------------------------------------------------
     */

    const body =
      await request.json();

    /*
     * -------------------------------------------------------
     * Resolve target command ID
     *
     * Accept the ID from the normal location first,
     * then from the possible structures used by the
     * current frontend.
     * -------------------------------------------------------
     */

    const targetCommandId =
      body?.target_command_id ||
      body?.input_data?.target_command_id ||
      body?.command?.target_command_id ||
      body?.command?.input_data?.target_command_id ||
      body?.id ||
      null;

    if (
      !targetCommandId ||
      typeof targetCommandId !==
        "string"
    ) {
      return json(
        {
          error:
            "target_command_id مطلوب.",
          received: body,
        },
        400
      );
    }

    /*
     * -------------------------------------------------------
     * Authenticated user
     * -------------------------------------------------------
     */

    const cookieStore =
      await cookies();

    const authClient =
      createServerClient(
        SUPABASE_URL,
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
                // Ignore cookie write errors
                // in server contexts where cookies
                // cannot be modified.
              }
            },
          },
        }
      );

    const {
      data: {
        user,
      },
      error: authError,
    } =
      await authClient.auth.getUser();

    if (
      authError ||
      !user
    ) {
      return json(
        {
          error:
            "يجب تسجيل الدخول أولاً.",
        },
        401
      );
    }

    /*
     * -------------------------------------------------------
     * Service role client
     * -------------------------------------------------------
     */

    const serviceClient =
      createSupabaseClient(
        SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY,
        {
          auth: {
            autoRefreshToken: false,
            persistSession: false,
          },
        }
      );

    /*
     * -------------------------------------------------------
     * Super Admin authorization
     *
     * profiles does NOT contain is_active.
     * The correct field is account_status.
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
      !profile ||
      profile.is_super_admin !== true ||
      profile.account_status !==
        "active"
    ) {
      return json(
        {
          error:
            "غير مصرح. Rollback متاح للـ Super Admin فقط.",
        },
        403
      );
    }

    /*
     * -------------------------------------------------------
     * Load target command
     * -------------------------------------------------------
     */

    const {
      data: targetCommand,
      error: commandError,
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
      commandError ||
      !targetCommand
    ) {
      return json(
        {
          error:
            "الأمر المطلوب عمل Rollback له غير موجود.",
          details:
            commandError?.message ||
            null,
        },
        404
      );
    }

    /*
     * -------------------------------------------------------
     * Rollback data
     * -------------------------------------------------------
     */

    const rollbackData =
      targetCommand?.output_data
        ?.rollback;

    let rollback;

    try {
      rollback =
        ensureRollbackAvailable(
          rollbackData
        );
    } catch (error) {
      return json(
        {
          error:
            error?.message ||
            "بيانات Rollback غير صالحة.",
        },
        400
      );
    }

    /*
     * -------------------------------------------------------
     * Normalize path
     * -------------------------------------------------------
     */

    let filePath;

    try {
      filePath =
        normalizePath(
          rollback.path
        );
    } catch (error) {
      return json(
        {
          error:
            error?.message ||
            "مسار الملف غير صالح.",
        },
        400
      );
    }

    /*
     * -------------------------------------------------------
     * Make sure the rollback snapshot contains
     * the previous content.
     * -------------------------------------------------------
     */

    const previousContent =
      typeof rollback.previous_content ===
      "string"
        ? rollback.previous_content
        : null;

    const previousExists =
      rollback.previous_exists !==
      false;

    if (
      previousExists &&
      previousContent ===
        null
    ) {
      return json(
        {
          error:
            "Rollback غير ممكن: المحتوى السابق للملف غير موجود في snapshot.",
        },
        400
      );
    }

    /*
     * -------------------------------------------------------
     * Read current GitHub state
     * -------------------------------------------------------
     */

    const current =
      await getCurrentGitHubFile(
        filePath
      );

    /*
     * -------------------------------------------------------
     * Safety check:
     *
     * We do not blindly overwrite a file that changed
     * after the original command unless the current SHA
     * matches the SHA created by that command.
     *
     * If the rollback snapshot has created_sha and the
     * current GitHub file is different, stop.
     * -------------------------------------------------------
     */

    const expectedCurrentSha =
      rollback.created_sha ||
      rollback.after_sha ||
      rollback.current_sha ||
      null;

    if (
      expectedCurrentSha &&
      current?.exists &&
      current.sha &&
      current.sha !==
        expectedCurrentSha
    ) {
      return json(
        {
          error:
            "تم إيقاف Rollback لحماية الملف: الملف الحالي تغيّر بعد تنفيذ الأمر الأصلي.",
          details: {
            path: filePath,
            expected_sha:
              expectedCurrentSha,
            current_sha:
              current.sha,
          },
        },
        409
      );
    }

    /*
     * -------------------------------------------------------
     * Prepare rollback command
     * -------------------------------------------------------
     */

    const rollbackCommandInput = {
      target_command_id:
        targetCommandId,
      path: filePath,
      previous_sha:
        rollback.previous_sha ||
        null,
      current_sha:
        current?.sha ||
        null,
      previous_exists:
        previousExists,
    };

    /*
     * -------------------------------------------------------
     * Create new command
     * -------------------------------------------------------
     */

    const {
      data: rollbackCommand,
      error: insertCommandError,
    } =
      await serviceClient
        .from(
          "ai_employee_commands"
        )
        .insert({
          ai_employee_id:
            targetCommand.ai_employee_id,
          command_type:
            "rollback",
          status:
            "pending",
          risk_level:
            "critical",
          requires_approval:
            true,
          input_data:
            rollbackCommandInput,
          created_by:
            user.id,
        })
        .select("*")
        .single();

    if (
      insertCommandError ||
      !rollbackCommand
    ) {
      return json(
        {
          error:
            "تعذر إنشاء أمر Rollback.",
          details:
            insertCommandError?.message ||
            null,
        },
        500
      );
    }

    /*
     * -------------------------------------------------------
     * Create approval request
     * -------------------------------------------------------
     */

    const {
      error: approvalError,
    } =
      await serviceClient
        .from(
          "ai_employee_approvals"
        )
        .insert({
          command_id:
            rollbackCommand.id,
          requested_by:
            user.id,
          status:
            "pending",
          risk_level:
            "critical",
        });

    if (approvalError) {
      await serviceClient
        .from(
          "ai_employee_commands"
        )
        .update({
          status:
            "failed",
          error_message:
            approvalError.message,
        })
        .eq(
          "id",
          rollbackCommand.id
        );

      return json(
        {
          error:
            "تم إنشاء الأمر لكن تعذر إنشاء طلب الموافقة.",
          details:
            approvalError.message,
        },
        500
      );
    }

    /*
     * -------------------------------------------------------
     * Execute rollback immediately only after approval
     *
     * This route creates the critical command and approval
     * request. Actual file restoration is handled by the
     * approved execution flow.
     * -------------------------------------------------------
     */

    return json(
      {
        success: true,
        message:
          "تم إنشاء طلب Rollback بنجاح وينتظر موافقة Super Admin.",
        command: {
          id: rollbackCommand.id,
          target_command_id:
            targetCommandId,
          path: filePath,
          status:
            rollbackCommand.status,
          risk_level:
            rollbackCommand.risk_level,
          requires_approval:
            rollbackCommand.requires_approval,
        },
      },
      200
    );
  } catch (error) {
    console.error(
      "AI Employee Rollback Error:",
      error
    );

    return json(
      {
        error:
          error?.message ||
          "حدث خطأ غير متوقع أثناء تنفيذ Rollback.",
      },
      500
    );
  }
}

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
  "suqaiapp-creator";

const GITHUB_REPO =
  "suq-ai";

const GITHUB_BRANCH =
  "main";

const MAX_FILE_SIZE =
  500000;

/*
 * =========================================================
 * RESPONSE
 * =========================================================
 */

function json(
  data,
  status = 200
) {
  return NextResponse.json(
    data,
    { status }
  );
}

/*
 * =========================================================
 * SAFE LOGGING
 * =========================================================
 */

async function safeLog(
  serviceClient,
  commandId,
  event,
  data = {}
) {
  try {
    const { data: command } =
      await serviceClient
        .from("ai_employee_commands")
        .select("execution_log")
        .eq("id", commandId)
        .single();

    if (!command) {
      return;
    }

    const existing =
      Array.isArray(command.execution_log)
        ? command.execution_log
        : [];

    const nextLog = [
      ...existing,
      {
        event,
        data,
        created_at:
          new Date().toISOString(),
      },
    ];

    await serviceClient
      .from("ai_employee_commands")
      .update({
        execution_log:
          nextLog,
        updated_at:
          new Date().toISOString(),
      })
      .eq("id", commandId);
  } catch {
    /*
     * Logging must never break rollback.
     */
  }
}

/*
 * =========================================================
 * PATH SAFETY
 * =========================================================
 */

function normalizePath(
  value
) {
  if (
    typeof value !==
    "string"
  ) {
    throw new Error(
      "مسار الملف غير صالح."
    );
  }

  const path =
    value
      .trim()
      .replace(/^\/+/, "");

  if (!path) {
    throw new Error(
      "مسار الملف مطلوب."
    );
  }

  if (
    path.includes("..") ||
    path.includes("\\") ||
    path === ".env" ||
    path.startsWith(".env.") ||
    path.includes("/.env") ||
    path.includes("/node_modules/") ||
    path.startsWith("node_modules/") ||
    path.includes("/.git/") ||
    path.startsWith(".git/") ||
    path.includes("/.vercel/") ||
    path.startsWith(".vercel/")
  ) {
    throw new Error(
      "هذا المسار محظور."
    );
  }

  return path;
}

/*
 * =========================================================
 * GITHUB
 * =========================================================
 */

async function githubRequest(
  path,
  options = {}
) {
  if (!GITHUB_TOKEN) {
    throw new Error(
      "GITHUB_TOKEN غير موجود."
    );
  }

  const response =
    await fetch(
      `https://api.github.com${path}`,
      {
        ...options,
        headers: {
          Accept:
            "application/vnd.github+json",
          Authorization:
            `Bearer ${GITHUB_TOKEN}`,
          "X-GitHub-Api-Version":
            "2022-11-28",
          ...(options.headers || {}),
        },
        cache: "no-store",
      }
    );

  const text =
    await response.text();

  let data = null;

  try {
    data =
      text
        ? JSON.parse(text)
        : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    const message =
      data &&
      typeof data === "object" &&
      data.message
        ? data.message
        : `GitHub request failed: ${response.status}`;

    const error =
      new Error(message);

    error.status =
      response.status;

    error.githubData =
      data;

    throw error;
  }

  return data;
}

async function githubGet(
  path
) {
  return githubRequest(
    path,
    {
      method: "GET",
    }
  );
}

async function githubReadFile(
  path
) {
  const normalized =
    normalizePath(path);

  const data =
    await githubGet(
      `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${encodeURIComponent(normalized)}?ref=${encodeURIComponent(GITHUB_BRANCH)}`
    );

  if (
    !data ||
    Array.isArray(data) ||
    data.type !== "file"
  ) {
    throw new Error(
      "ملف GitHub غير موجود أو ليس ملفًا."
    );
  }

  const content =
    Buffer.from(
      data.content || "",
      "base64"
    ).toString("utf8");

  return {
    path:
      normalized,
    sha:
      data.sha || null,
    content,
    size:
      Buffer.byteLength(
        content,
        "utf8"
      ),
  };
}

async function githubWrite(
  path,
  content,
  currentSha,
  message
) {
  const normalized =
    normalizePath(path);

  const encoded =
    Buffer.from(
      content,
      "utf8"
    ).toString("base64");

  return githubRequest(
    `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${encodeURIComponent(normalized)}`,
    {
      method: "PUT",
      headers: {
        "Content-Type":
          "application/json",
      },
      body: JSON.stringify({
        message,
        content: encoded,
        branch:
          GITHUB_BRANCH,
        sha:
          currentSha,
      }),
    }
  );
}

/*
 * =========================================================
 * GIT BLOB SHA
 * =========================================================
 *
 * نتأكد أن previous_content يطابق
 * previous_sha الحقيقي قبل السماح بالاسترجاع.
 * =========================================================
 */

function calculateGitBlobSha(
  content
) {
  const buffer =
    Buffer.from(
      content,
      "utf8"
    );

  const header =
    Buffer.from(
      `blob ${buffer.length}\0`,
      "utf8"
    );

  return createHash("sha1")
    .update(
      Buffer.concat([
        header,
        buffer,
      ])
    )
    .digest("hex");
}

/*
 * =========================================================
 * AUTHENTICATED CLIENT
 * =========================================================
 */

async function getAuthenticatedClient() {
  const cookieStore =
    await cookies();

  const supabase =
    createServerClient(
      SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },

          setAll(
            cookiesToSet
          ) {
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
              /*
               * Server component / route context
               * may reject cookie writes.
               */
            }
          },
        },
      }
    );

  return supabase;
}

/*
 * =========================================================
 * EXECUTION LOG HELPER
 * =========================================================
 */

function appendExecutionLog(
  existing,
  event,
  data = {}
) {
  const current =
    Array.isArray(existing)
      ? existing
      : [];

  return [
    ...current,
    {
      actor:
        "ai_employee",
      event,
      data,
      created_at:
        new Date().toISOString(),
    },
  ];
}

/*
 * =========================================================
 * FAIL COMMAND
 * =========================================================
 */

async function markFailed(
  serviceClient,
  commandId,
  message
) {
  try {
    const { data: command } =
      await serviceClient
        .from("ai_employee_commands")
        .select(
          "execution_log"
        )
        .eq(
          "id",
          commandId
        )
        .single();

    const executionLog =
      appendExecutionLog(
        command?.execution_log,
        "rollback_failed",
        {
          error:
            message,
        }
      );

    const { error } =
      await serviceClient.rpc(
        "fail_ai_employee_command",
        {
          p_command_id:
            commandId,
          p_error_message:
            message,
        }
      );

    if (error) {
      await serviceClient
        .from(
          "ai_employee_commands"
        )
        .update({
          status:
            "failed",
          error_message:
            message,
          execution_log:
            executionLog,
          completed_at:
            new Date().toISOString(),
          updated_at:
            new Date().toISOString(),
        })
        .eq(
          "id",
          commandId
        );
    }
  } catch {
    /*
     * لا نسمح لفشل تسجيل الخطأ
     * بإخفاء الخطأ الأصلي.
     */
  }
}

/*
 * =========================================================
 * POST
 * =========================================================
 */

export async function POST(
  request
) {
  let commandId =
    null;

  let serviceClient =
    null;

  try {
    /*
     * -------------------------------------------------------
     * VALIDATE ENV
     * -------------------------------------------------------
     */

    if (
      !SUPABASE_URL ||
      !SUPABASE_SERVICE_ROLE_KEY
    ) {
      return json(
        {
          error:
            "إعدادات Supabase غير مكتملة.",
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
     * AUTH
     * -------------------------------------------------------
     */

    const supabase =
      await getAuthenticatedClient();

    const {
      data: {
        user,
      },
      error: authError,
    } =
      await supabase.auth.getUser();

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
          "id,is_super_admin,is_active"
        )
        .eq(
          "id",
          user.id
        )
        .single();

    if (
      profileError ||
      !profile ||
      profile.is_super_admin !==
        true ||
      profile.is_active ===
        false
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
     * INPUT
     * -------------------------------------------------------
     */

    const inputData =
      await request.json();

    commandId =
      inputData?.command_id;

    if (
      !commandId
    ) {
      return json(
        {
          error:
            "command_id مطلوب.",
        },
        400
      );
    }

    /*
     * -------------------------------------------------------
     * LOAD ROLLBACK COMMAND
     * -------------------------------------------------------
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
          error:
            "أمر Rollback غير موجود.",
        },
        404
      );
    }

    if (
      command.status !==
      "running"
    ) {
      return json(
        {
          error:
            `أمر Rollback يجب أن يكون running. الحالة الحالية: ${command.status}`,
        },
        409
      );
    }

    /*
     * -------------------------------------------------------
     * AI EMPLOYEE
     * -------------------------------------------------------
     */

    const {
      data: employee,
      error: employeeError,
    } =
      await serviceClient
        .from(
          "ai_employees"
        )
        .select(
          "id,is_active"
        )
        .eq(
          "id",
          command.ai_employee_id
        )
        .single();

    if (
      employeeError ||
      !employee ||
      employee.is_active !==
        true
    ) {
      throw new Error(
        "موظف AI غير نشط."
      );
    }

    /*
     * -------------------------------------------------------
     * CAPABILITY
     * -------------------------------------------------------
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
          command.ai_employee_id
        )
        .eq(
          "capability_key",
          "rollback"
        )
        .single();

    if (
      capabilityError ||
      !capability
    ) {
      throw new Error(
        "قدرة rollback غير موجودة لهذا الموظف."
      );
    }

    if (
      capability.enabled !==
      true
    ) {
      throw new Error(
        "قدرة rollback غير مفعلة."
      );
    }

    if (
      capability.requires_approval !==
        true &&
      command.requires_approval ===
        true
    ) {
      /*
       * لا نوقف التنفيذ هنا؛
       * command نفسه يظل صاحب القرار النهائي.
       */
    }

    if (
      command.approval_status !==
      "approved"
    ) {
      throw new Error(
        "Rollback يحتاج موافقة Super Admin."
      );
    }

    /*
     * -------------------------------------------------------
     * TARGET COMMAND
     * -------------------------------------------------------
     */

    const targetCommandId =
      inputData?.target_command_id ||
      command.input_data?.target_command_id;

    if (
      !targetCommandId
    ) {
      throw new Error(
        "target_command_id مطلوب."
      );
    }

    if (
      targetCommandId ===
      commandId
    ) {
      throw new Error(
        "لا يمكن تنفيذ Rollback على نفس الأمر."
      );
    }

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
        "الأمر المستهدف للـ Rollback غير موجود."
      );
    }

    /*
     * -------------------------------------------------------
     * TARGET VALIDATION
     * -------------------------------------------------------
     */

    if (
      targetCommand.status !==
      "completed"
    ) {
      throw new Error(
        "لا يمكن عمل Rollback إلا لأمر مكتمل."
      );
    }

    /*
     * نسمح بالرجوع عن edit_files
     * أو Rollback سابق.
     *
     * هذا يسمح بعمل Rollback متسلسل
     * إذا احتجنا ذلك لاحقاً.
     */

    if (
      targetCommand.command_type !==
        "edit_files" &&
      targetCommand.command_type !==
        "rollback"
    ) {
      throw new Error(
        "الأمر المستهدف لا يحتوي على Snapshot قابل للاسترجاع."
      );
    }

    const targetOutput =
      targetCommand.output_data ||
      {};

    const rollbackSnapshot =
      targetOutput.rollback;

    if (
      !rollbackSnapshot ||
      rollbackSnapshot.available !==
        true
    ) {
      throw new Error(
        "لا توجد Rollback Snapshot صالحة لهذا الأمر."
      );
    }

    /*
     * -------------------------------------------------------
     * SNAPSHOT DATA
     * -------------------------------------------------------
     */

    const path =
      normalizePath(
        rollbackSnapshot.path
      );

    const previousSha =
      rollbackSnapshot.previous_sha;

    const previousContent =
      rollbackSnapshot.previous_content;

    const expectedCurrentSha =
      targetOutput.new_sha;

    if (
      typeof previousSha !==
      "string" ||
      !previousSha
    ) {
      throw new Error(
        "previous_sha غير موجود في Snapshot."
      );
    }

    if (
      typeof previousContent !==
      "string"
    ) {
      throw new Error(
        "previous_content غير موجود في Snapshot."
      );
    }

    if (
      Buffer.byteLength(
        previousContent,
        "utf8"
      ) >
      MAX_FILE_SIZE
    ) {
      throw new Error(
        "حجم Snapshot أكبر من الحد المسموح."
      );
    }

    /*
     * -------------------------------------------------------
     * VERIFY SNAPSHOT INTEGRITY
     * -------------------------------------------------------
     */

    const calculatedPreviousSha =
      calculateGitBlobSha(
        previousContent
      );

    if (
      calculatedPreviousSha !==
      previousSha
    ) {
      throw new Error(
        "Snapshot غير صالح: محتوى previous_content لا يطابق previous_sha."
      );
    }

    await safeLog(
      serviceClient,
      commandId,
      "rollback_snapshot_validated",
      {
        target_command_id:
          targetCommandId,
        path,
        previous_sha:
          previousSha,
      }
    );

    /*
     * -------------------------------------------------------
     * READ CURRENT GITHUB FILE
     * -------------------------------------------------------
     */

    const currentFile =
      await githubReadFile(
        path
      );

    await safeLog(
      serviceClient,
      commandId,
      "rollback_current_file_read",
      {
        path,
        current_sha:
          currentFile.sha,
        current_size:
          currentFile.size,
      }
    );

    /*
     * -------------------------------------------------------
     * CONCURRENCY / SAFETY CHECK
     * -------------------------------------------------------
     *
     * إذا كان الملف تغيّر بعد الأمر المستهدف،
     * نرفض Rollback حتى لا نمسح تعديلات أحدث.
     * -------------------------------------------------------
     */

    if (
      !expectedCurrentSha
    ) {
      throw new Error(
        "الأمر المستهدف لا يحتوي على new_sha؛ تم رفض Rollback لأسباب أمنية."
      );
    }

    if (
      currentFile.sha !==
      expectedCurrentSha
    ) {
      throw new Error(
        "تم رفض Rollback: الملف تغيّر بعد تنفيذ الأمر المستهدف، ولن يتم الكتابة فوق التغييرات الأحدث."
      );
    }

    /*
     * -------------------------------------------------------
     * CURRENT SNAPSHOT
     * -------------------------------------------------------
     *
     * نحفظ النسخة الحالية قبل الاسترجاع،
     * حتى يبقى بالإمكان الرجوع عن عملية Rollback نفسها.
     * -------------------------------------------------------
     */

    const currentSnapshot =
      {
        available:
          true,
        path,
        branch:
          GITHUB_BRANCH,
        previous_sha:
          currentFile.sha,
        previous_content:
          currentFile.content,
        created_at:
          new Date().toISOString(),
      };

    await safeLog(
      serviceClient,
      commandId,
      "rollback_current_snapshot_created",
      {
        path,
        previous_sha:
          currentSnapshot.previous_sha,
      }
    );

    /*
     * -------------------------------------------------------
     * WRITE ROLLBACK
     * -------------------------------------------------------
     */

    const commitMessage =
      `AI Employee: rollback ${path}`;

    const writeResult =
      await githubWrite(
        path,
        previousContent,
        currentFile.sha,
        commitMessage
      );

    const newSha =
      writeResult?.content?.sha ||
      null;

    const commitSha =
      writeResult?.commit?.sha ||
      null;

    await safeLog(
      serviceClient,
      commandId,
      "rollback_github_write_completed",
      {
        path,
        previous_sha:
          currentFile.sha,
        restored_sha:
          newSha,
        commit_sha:
          commitSha,
      }
    );

    /*
     * -------------------------------------------------------
     * VERIFY RESTORED FILE
     * -------------------------------------------------------
     */

    const verifiedFile =
      await githubReadFile(
        path
      );

    if (
      verifiedFile.content !==
      previousContent
    ) {
      throw new Error(
        "فشل التحقق: محتوى الملف بعد Rollback لا يطابق Snapshot."
      );
    }

    if (
      verifiedFile.sha !==
      previousSha
    ) {
      throw new Error(
        "فشل التحقق: SHA الملف بعد Rollback لا يطابق previous_sha المتوقع."
      );
    }

    await safeLog(
      serviceClient,
      commandId,
      "rollback_verified",
      {
        path,
        verified_sha:
          verifiedFile.sha,
        verified:
          true,
      }
    );

    /*
     * -------------------------------------------------------
     * OUTPUT
     * -------------------------------------------------------
     */

    const outputData =
      {
        mode:
          "rollback",

        target_command_id:
          targetCommandId,

        path,

        branch:
          GITHUB_BRANCH,

        files_modified:
          true,

        files_created:
          false,

        github_write_used:
          true,

        github_write_verified:
          true,

        deployment_triggered:
          true,

        openai_used:
          false,

        runway_used:
          false,

        points_charged:
          0,

        previous_sha:
          currentFile.sha,

        restored_sha:
          verifiedFile.sha,

        commit_sha:
          commitSha,

        expected_target_sha:
          expectedCurrentSha,

        safety_check:
          {
            target_completed:
              true,

            target_sha_matched:
              true,

            snapshot_verified:
              true,

            github_write_verified:
              true,

            newer_changes_protected:
              true,
          },

        rollback:
          currentSnapshot,
      };

    /*
     * -------------------------------------------------------
     * COMPLETE COMMAND
     * -------------------------------------------------------
     */

    const {
      error: completeError,
    } =
      await serviceClient.rpc(
        "complete_ai_employee_command",
        {
          p_command_id:
            commandId,
          p_result:
            "تم تنفيذ Rollback بنجاح.",
          p_output_data:
            outputData,
        }
      );

    if (
      completeError
    ) {
      throw new Error(
        `تم تنفيذ Rollback لكن تعذر إكمال الأمر في قاعدة البيانات: ${completeError.message}`
      );
    }

    await safeLog(
      serviceClient,
      commandId,
      "rollback_completed",
      {
        target_command_id:
          targetCommandId,
        path,
        commit_sha:
          commitSha,
      }
    );

    /*
     * -------------------------------------------------------
     * RESPONSE
     * -------------------------------------------------------
     */

    return json(
      {
        success:
          true,

        message:
          "تم تنفيذ Rollback بنجاح.",

        command_id:
          commandId,

        target_command_id:
          targetCommandId,

        output_data:
          outputData,
      },
      200
    );
  } catch (error) {
    const message =
      error?.message ||
      "حدث خطأ غير معروف أثناء تنفيذ Rollback.";

    if (
      serviceClient &&
      commandId
    ) {
      await markFailed(
        serviceClient,
        commandId,
        message
      );

      await safeLog(
        serviceClient,
        commandId,
        "rollback_failed",
        {
          error:
            message,
        }
      );
    }

    return json(
      {
        success:
          false,
        error:
          message,
      },
      error?.status >= 400 &&
        error.status < 600
        ? error.status
        : 500
    );
  }
}

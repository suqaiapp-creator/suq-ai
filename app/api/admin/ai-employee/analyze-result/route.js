
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import {
  analyzeWalmResult,
  getWalmBrainInfo,
} from "../../../../../lib/ai-employee/brain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/*
 * ==========================================
 * ZAHLA AI - WALM RESULT ANALYSIS API
 * Version 1.0.0
 * ==========================================
 */

const MAX_REQUEST_BYTES = 16000;
const MAX_CONTENT_BYTES = 24000;
const MAX_QUESTION_LENGTH = 2000;

const SUPPORTED_TYPES = [
  "read_project_files",
  "analyze_code",
  "suggest_changes",
  "run_build",
];

/*
 * RESPONSE
 */

function json(data, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control":
        "no-store, no-cache, must-revalidate",
    },
  });
}

/*
 * AUTHENTICATED CLIENT
 */

async function getAuthenticatedClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },

        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(
              ({ name, value, options }) => {
                cookieStore.set(
                  name,
                  value,
                  options
                );
              }
            );
          } catch {}
        },
      },
    }
  );
}

/*
 * AUTHORIZATION
 */

async function authorizeRequest() {
  const supabase =
    await getAuthenticatedClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      authorized: false,
      status: 401,
      error: "يجب تسجيل الدخول أولاً.",
    };
  }

  const {
    data: profile,
    error: profileError,
  } = await supabase
    .from("profiles")
    .select(
      "id, is_super_admin, account_status"
    )
    .eq("id", user.id)
    .single();

  if (
    profileError ||
    !profile ||
    profile.is_super_admin !== true ||
    profile.account_status !== "active"
  ) {
    return {
      authorized: false,
      status: 403,
      error:
        "التحليل الذكي متاح لحساب Super Admin نشط فقط.",
    };
  }

  return {
    authorized: true,
    supabase,
    user,
  };
}

/*
 * UUID VALIDATION
 */

function isValidUUID(value) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

/*
 * SAFE OUTPUT SELECTION
 */

function selectFields(source, fields) {
  if (
    !source ||
    typeof source !== "object" ||
    Array.isArray(source)
  ) {
    return {};
  }

  const result = {};

  for (const field of fields) {
    if (
      Object.prototype.hasOwnProperty.call(
        source,
        field
      )
    ) {
      result[field] = source[field];
    }
  }

  return result;
}

/*
 * BUILD RESULT SELECTION
 */

function selectBuildResult(output) {
  const result = selectFields(
    output,
    [
      "build_mode",
      "build_executed",
      "build_completed",
      "passed",
      "failed_checks",
      "reason",
      "commit",
      "note",
    ]
  );

  const packageFields = [
    "passed",
    "reason",
    "dependency_count",
    "dev_dependency_count",
    "has_next",
    "has_react",
    "has_react_dom",
  ];

  if (output.package) {
    result.package = selectFields(
      output.package,
      packageFields
    );
  }

  if (output.preflight) {
    result.preflight = selectFields(
      output.preflight,
      [
        "build_mode",
        "build_executed",
        "passed",
        "failed_checks",
        "note",
      ]
    );

    if (output.preflight.package) {
      result.preflight.package =
        selectFields(
          output.preflight.package,
          packageFields
        );
    }
  }

  if (output.vercel) {
    result.vercel = selectFields(
      output.vercel,
      [
        "completed",
        "success",
        "commit",
        "attempts",
        "last_state",
      ]
    );

    if (output.vercel.status) {
      result.vercel.status =
        selectFields(
          output.vercel.status,
          [
            "state",
            "context",
            "description",
            "updated_at",
          ]
        );
    }
  }

  return result;
}

/*
 * PREPARE TRUSTED DATABASE RESULT
 */

function prepareCommandResult(command) {
  const output = command.output_data;

  if (
    !output ||
    typeof output !== "object" ||
    Array.isArray(output)
  ) {
    throw new Error(
      "لا توجد نتيجة صالحة لهذا الأمر."
    );
  }

  const commandType =
    command.command_type;

  let path = null;
  let content = "";

  if (commandType !== "run_build") {
    path = output.path;

    if (
      typeof path !== "string" ||
      !path.trim()
    ) {
      throw new Error(
        "مسار الملف غير موجود في نتيجة التنفيذ."
      );
    }
  }

  /*
   * READ FILE
   */

  if (
    commandType === "read_project_files"
  ) {
    if (
      output.github_read !== true ||
      typeof output.content !== "string"
    ) {
      throw new Error(
        "لا توجد قراءة ملف مؤكدة للتحليل."
      );
    }

    content = output.content;
  }

  /*
   * CODE ANALYSIS
   */

  else if (
    commandType === "analyze_code"
  ) {
    if (output.github_read !== true) {
      throw new Error(
        "نتيجة تحليل الكود غير مؤكدة."
      );
    }

    content = JSON.stringify(
      selectFields(output, [
        "path",
        "size_bytes",
        "lines",
        "imports",
        "exports",
        "functions",
        "async_functions",
        "todos",
        "console_logs",
        "api_route",
        "notes",
      ]),
      null,
      2
    );
  }

  /*
   * SUGGEST CHANGES
   */

  else if (
    commandType === "suggest_changes"
  ) {
    if (output.github_read !== true) {
      throw new Error(
        "نتيجة اقتراح التعديلات غير مؤكدة."
      );
    }

    content = JSON.stringify(
      selectFields(output, [
        "path",
        "suggestions",
        "count",
      ]),
      null,
      2
    );
  }

  /*
   * BUILD
   */

  else if (
    commandType === "run_build"
  ) {
    if (
      typeof output.passed !== "boolean"
    ) {
      throw new Error(
        "نتيجة Build غير صالحة."
      );
    }

    content = JSON.stringify(
      selectBuildResult(output),
      null,
      2
    );
  }

  else {
    throw new Error(
      "نوع الأمر غير مدعوم."
    );
  }

  if (!content.trim()) {
    throw new Error(
      "لا يوجد محتوى للتحليل."
    );
  }

  if (
    Buffer.byteLength(
      content,
      "utf8"
    ) > MAX_CONTENT_BYTES
  ) {
    throw new Error(
      "المحتوى أكبر من الحد المسموح للتحليل الذكي."
    );
  }

  return {
    path,
    content,
  };
}

/*
 * GET - ANALYSIS STATUS
 */

export async function GET() {
  try {
    const auth =
      await authorizeRequest();

    if (!auth.authorized) {
      return json(
        {
          success: false,
          error: auth.error,
        },
        auth.status
      );
    }

    const brain =
      getWalmBrainInfo();

    return json({
      success: true,

      assistant: "والم",

      version: "1.0.0",

      mode: "result_analysis",

      configured:
        brain.configured,

      brain_version:
        brain.version,

      model:
        brain.model,

      supported_command_types:
        SUPPORTED_TYPES,

      limits: {
        content_bytes:
          MAX_CONTENT_BYTES,

        question_length:
          MAX_QUESTION_LENGTH,
      },

      safety: {
        super_admin_only: true,
        completed_commands_only: true,
        database_source_only: true,
        consent_required: true,
        automatic_analysis: false,
        direct_execution: false,
        github_write: false,
        database_write: false,
      },
    });
  } catch (error) {
    console.error(
      "Walm analysis status error:",
      error?.name || "UnknownError"
    );

    return json(
      {
        success: false,
        error:
          "تعذر التحقق من حالة التحليل الذكي.",
      },
      500
    );
  }
}

/*
 * POST - ANALYZE COMPLETED COMMAND
 */

export async function POST(request) {
  try {
    /*
     * ORIGIN CHECK
     */

    const origin =
      request.headers.get("origin");

    const requestOrigin =
      new URL(request.url).origin;

    if (
      origin &&
      origin !== requestOrigin
    ) {
      return json(
        {
          success: false,
          error:
            "مصدر الطلب غير مصرح به.",
        },
        403
      );
    }

    /*
     * AUTHORIZATION
     */

    const auth =
      await authorizeRequest();

    if (!auth.authorized) {
      return json(
        {
          success: false,
          error: auth.error,
        },
        auth.status
      );
    }

    const { supabase } = auth;

    /*
     * REQUEST VALIDATION
     */

    const contentType =
      request.headers.get(
        "content-type"
      ) || "";

    if (
      !contentType
        .toLowerCase()
        .includes("application/json")
    ) {
      return json(
        {
          success: false,
          error:
            "نوع الطلب غير مدعوم.",
        },
        415
      );
    }

    const contentLength = Number(
      request.headers.get(
        "content-length"
      ) || 0
    );

    if (
      contentLength >
      MAX_REQUEST_BYTES
    ) {
      return json(
        {
          success: false,
          error:
            "حجم الطلب أكبر من الحد المسموح.",
        },
        413
      );
    }

    const rawBody =
      await request.text();

    if (
      Buffer.byteLength(
        rawBody,
        "utf8"
      ) > MAX_REQUEST_BYTES
    ) {
      return json(
        {
          success: false,
          error:
            "حجم الطلب أكبر من الحد المسموح.",
        },
        413
      );
    }

    let body;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return json(
        {
          success: false,
          error:
            "بيانات الطلب غير صالحة.",
        },
        400
      );
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return json(
        {
          success: false,
          error:
            "بيانات الطلب غير صالحة.",
        },
        400
      );
    }

    /*
     * ACCEPT ONLY EXPECTED INPUT
     */

    const allowedFields = [
      "command_id",
      "question",
      "consent",
    ];

    if (
      Object.keys(body).some(
        (key) =>
          !allowedFields.includes(key)
      )
    ) {
      return json(
        {
          success: false,
          error:
            "يحتوي الطلب على حقول غير مسموحة.",
        },
        400
      );
    }

    const commandId =
      body.command_id;

    if (!isValidUUID(commandId)) {
      return json(
        {
          success: false,
          error:
            "معرف الأمر غير صالح.",
        },
        400
      );
    }

    /*
     * EXPLICIT CONSENT
     */

    if (body.consent !== true) {
      return json(
        {
          success: false,
          error:
            "يجب الموافقة على إرسال نتيجة الأمر إلى OpenAI للتحليل الذكي.",
        },
        400
      );
    }

    if (
      body.question != null &&
      typeof body.question !== "string"
    ) {
      return json(
        {
          success: false,
          error:
            "سؤال التحليل غير صالح.",
        },
        400
      );
    }

    const question =
      body.question?.trim() || "";

    if (
      question.length >
      MAX_QUESTION_LENGTH
    ) {
      return json(
        {
          success: false,
          error:
            "سؤال التحليل طويل جداً.",
        },
        400
      );
    }

    /*
     * LOAD COMMAND FROM DATABASE
     *
     * Uses authenticated client.
     * Existing RLS remains enforced.
     */

    const {
      data: command,
      error: commandError,
    } = await supabase
      .from("ai_employee_commands")
      .select(
        "id, ai_employee_id, command_type, status, output_data, completed_at, requires_approval, approval_status"
      )
      .eq("id", commandId)
      .maybeSingle();

    if (commandError || !command) {
      return json(
        {
          success: false,
          error:
            "الأمر غير موجود أو لا تملك صلاحية الوصول إليه.",
        },
        404
      );
    }

    /*
     * COMPLETED COMMAND ONLY
     */

    if (
      command.status !== "completed" ||
      !command.completed_at
    ) {
      return json(
        {
          success: false,
          error:
            "يمكن تحليل الأوامر المكتملة فقط.",
        },
        409
      );
    }

    if (
      !SUPPORTED_TYPES.includes(
        command.command_type
      )
    ) {
      return json(
        {
          success: false,
          error:
            "نوع الأمر غير مدعوم للتحليل الذكي.",
        },
        400
      );
    }

    if (
      command.requires_approval === true &&
      command.approval_status !== "approved"
    ) {
      return json(
        {
          success: false,
          error:
            "الأمر لا يملك الموافقة المطلوبة.",
        },
        403
      );
    }

    /*
     * VERIFY AI EMPLOYEE
     */

    const {
      data: employee,
      error: employeeError,
    } = await supabase
      .from("ai_employees")
      .select("id, name, status")
      .eq(
        "id",
        command.ai_employee_id
      )
      .maybeSingle();

    if (
      employeeError ||
      !employee ||
      employee.status !== "active"
    ) {
      return json(
        {
          success: false,
          error:
            "الموظف الذكي غير موجود أو غير نشط.",
        },
        403
      );
    }

    /*
     * VERIFY CAPABILITY
     */

    const {
      data: capability,
      error: capabilityError,
    } = await supabase
      .from("ai_employee_capabilities")
      .select(
        "enabled, requires_approval, risk_level"
      )
      .eq(
        "ai_employee_id",
        employee.id
      )
      .eq(
        "capability_key",
        command.command_type
      )
      .maybeSingle();

    if (
      capabilityError ||
      !capability ||
      capability.enabled !== true
    ) {
      return json(
        {
          success: false,
          error:
            "صلاحية الأمر غير مفعلة.",
        },
        403
      );
    }

    if (
      (
        capability.requires_approval === true ||
        ["high", "critical"].includes(
          capability.risk_level
        )
      ) &&
      command.approval_status !== "approved"
    ) {
      return json(
        {
          success: false,
          error:
            "صلاحيات الأمر الحالية تتطلب موافقة رسمية.",
        },
        403
      );
    }

    /*
     * CHECK BRAIN
     */

    const brain =
      getWalmBrainInfo();

    if (
      !brain.configured ||
      brain.capabilities
        ?.result_analysis_engine_ready !== true
    ) {
      return json(
        {
          success: false,
          error:
            "محرك التحليل الذكي غير جاهز.",
        },
        503
      );
    }

    /*
     * PREPARE DATABASE CONTENT
     */

    let prepared;

    try {
      prepared =
        prepareCommandResult(command);
    } catch (error) {
      return json(
        {
          success: false,
          error:
            error.message ||
            "تعذر تجهيز نتيجة الأمر.",
        },
        422
      );
    }

    /*
     * INTELLIGENT ANALYSIS
     *
     * No direct execution.
     * No command creation.
     * No database modification.
     * No GitHub modification.
     */

    const result =
      await analyzeWalmResult({
        command_id:
          command.id,

        command_type:
          command.command_type,

        command_status:
          command.status,

        path:
          prepared.path,

        content:
          prepared.content,

        question,

        consent: true,
      });

    /*
     * FINAL RESPONSE
     */

    return json({
      ...result,

      source: {
        type:
          "completed_database_command",

        command_id:
          command.id,

        command_type:
          command.command_type,

        command_status:
          command.status,

        completed_at:
          command.completed_at,
      },

      access: {
        role:
          "super_admin",

        authorized:
          true,

        employee_verified:
          true,

        capability_verified:
          true,
      },

      safety: {
        ...result.safety,

        database_source_verified:
          true,

        completed_command_verified:
          true,

        client_content_accepted:
          false,

        execution_performed:
          false,

        github_write_used:
          false,

        database_write_used:
          false,

        command_created:
          false,
      },
    });
  } catch (error) {
    console.error(
      "Walm result analysis error:",
      {
        name:
          error?.name || "UnknownError",

        status:
          error?.status || null,

        code:
          error?.code || null,
      }
    );

    if (error?.status === 429) {
      return json(
        {
          success: false,
          error:
            "خدمة الذكاء الاصطناعي مشغولة أو بلغ الحساب حد الاستخدام.",
        },
        429
      );
    }

    if (
      error?.name ===
      "APIConnectionTimeoutError"
    ) {
      return json(
        {
          success: false,
          error:
            "تأخر التحليل الذكي. حاول مرة أخرى.",
        },
        504
      );
    }

    return json(
      {
        success: false,
        error:
          "تعذر إكمال التحليل الذكي. قد يكون المحتوى غير مسموح أو حدث خطأ في الخدمة.",
      },
      500
    );
  }
}

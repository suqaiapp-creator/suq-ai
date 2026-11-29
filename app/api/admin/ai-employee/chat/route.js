
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import {
  askWalm,
  getWalmBrainInfo,
} from "../../../../../lib/ai-employee/brain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/*
 * ==========================================
 * SUQ AI - WALM CHAT API
 * Version 1.0
 * ==========================================
 */

const MAX_REQUEST_BYTES = 128000;
const MAX_MESSAGE_LENGTH = 8000;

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
 * AUTHENTICATED SUPABASE CLIENT
 */

async function getAuthenticatedClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,

    process.env
      .NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,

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
          } catch {
            // Cookie refresh may be unavailable.
          }
        },
      },
    }
  );
}

/*
 * SUPER ADMIN AUTHORIZATION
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
        "المحادثة متاحة لحساب Super Admin نشط فقط.",
    };
  }

  return {
    authorized: true,
    user,
    profile,
  };
}

/*
 * GET - BRAIN STATUS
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

    return json({
      success: true,
      brain: getWalmBrainInfo(),
      access: {
        role: "super_admin",
        authorized: true,
      },
    });
  } catch (error) {
    console.error(
      "Walm brain status error:",
      error?.name || "UnknownError"
    );

    return json(
      {
        success: false,
        error:
          "تعذر التحقق من حالة عقل والم.",
      },
      500
    );
  }
}

/*
 * POST - WALM CONVERSATION
 */

export async function POST(request) {
  try {
    /*
     * 1. SAME ORIGIN PROTECTION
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
     * 2. VERIFY USER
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

    /*
     * 3. VALIDATE CONTENT TYPE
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

    /*
     * 4. VALIDATE REQUEST SIZE
     */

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

    /*
     * 5. PARSE REQUEST
     */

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

    const message =
      typeof body.message === "string"
        ? body.message.trim()
        : "";

    const history =
      Array.isArray(body.history)
        ? body.history
        : [];

    if (!message) {
      return json(
        {
          success: false,
          error: "اكتب رسالتك أولاً.",
        },
        400
      );
    }

    if (
      message.length >
      MAX_MESSAGE_LENGTH
    ) {
      return json(
        {
          success: false,
          error:
            "الرسالة طويلة جداً.",
        },
        400
      );
    }

    /*
     * 6. VERIFY BRAIN CONFIGURATION
     */

    const brainInfo =
      getWalmBrainInfo();

    if (!brainInfo.configured) {
      return json(
        {
          success: false,
          error:
            "عقل والم غير مهيأ حالياً.",
        },
        503
      );
    }

    /*
     * 7. ASK WALM
     */

    const result = await askWalm({
      message,
      history,
    });

    /*
     * 8. RETURN RESPONSE
     */

    return json({
      ...result,

      access: {
        role: "super_admin",
        authorized: true,
      },

      safety: {
        conversation_only: true,
        execution_performed: false,
        approval_bypass: false,
        github_write_used: false,
        database_write_used: false,
      },
    });
  } catch (error) {
    console.error(
      "Walm chat error:",
      {
        name:
          error?.name ||
          "UnknownError",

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
            "تأخر رد والم. حاول مرة أخرى.",
        },
        504
      );
    }

    return json(
      {
        success: false,
        error:
          "تعذر الحصول على رد من والم حالياً.",
      },
      500
    );
  }
}

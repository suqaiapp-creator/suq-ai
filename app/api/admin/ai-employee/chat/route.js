import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { askWalm, getWalmBrainInfo, protectChatText } from "../../../../../lib/ai-employee/brain";
import { createConversationStore } from "../../../../../lib/ai-employee/conversations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
// ZAHLA AI - WALM CHAT API v2.3.0
const MAX_REQUEST_BYTES = 128000;
const MAX_MESSAGE_LENGTH = 8000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const access = { role: "super_admin", authorized: true };
function json(data, status = 200) {
  return NextResponse.json(data, { status, headers: {
    "Cache-Control": "no-store, no-cache, must-revalidate, private",
    "Content-Type": "application/json; charset=utf-8",
  } });
}
function failure(error, status, extra = {}) {
  return json({ success: false, error, ...extra }, status);
}
async function getAuthenticatedClient() {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(cookiesToSet) {
          try { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); }
          catch { /* Cookie refresh may be unavailable. */ }
        },
      },
    });
}
async function authorizeRequest() {
  const supabase = await getAuthenticatedClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { authorized: false, status: 401, error: "يجب تسجيل الدخول أولاً." };
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("id, is_super_admin, account_status").eq("id", user.id).single();
  if (profileError || !profile || profile.is_super_admin !== true || profile.account_status !== "active") {
    return { authorized: false, status: 403, error: "المحادثة متاحة لحساب Super Admin نشط فقط." };
  }
  return { authorized: true, user, profile, supabase };
}
export async function GET() {
  try {
    const auth = await authorizeRequest();
    if (!auth.authorized) return failure(auth.error, auth.status);
    return json({ success: true, brain: getWalmBrainInfo(), access,
      chat_api_version: "2.3.0", memory: { supported: true, legacy_supported: false, server_history: true, sensitive_message_rejection: true } });
  } catch (error) {
    console.error("Walm brain status error:", error?.name || "UnknownError");
    return failure("تعذر التحقق من حالة عقل والم.", 500);
  }
}
function safety(saved) {
  return { conversation_only: true, execution_performed: false, approval_bypass: false,
    github_write_used: false, database_write_used: saved };
}
function metadataFor(result) {
  return { model: result.model ?? null, response_id: result.response_id ?? null,
    usage: result.usage ?? {}, duration_ms: result.duration_ms ?? null,
    tools_used: result.tools_used === true, tool_error: result.tool_error ?? null,
    mode: result.mode ?? "conversation" };
}
async function savedReply(store, conversationId, requestId, duplicate) {
  const rows = await store.getRequestMessages(conversationId, requestId);
  const row = rows[1];
  const meta = row.metadata || {};
  return json({ success: true, assistant: "والم", reply: row.content,
    model: meta.model ?? null, response_id: meta.response_id ?? null,
    usage: duplicate ? { input_tokens: 0, output_tokens: 0, total_tokens: 0 } : meta.usage || {},
    original_usage: meta.usage || {}, duration_ms: meta.duration_ms ?? null,
    proposal: row.proposal ?? null, tools_used: meta.tools_used === true,
    tool_error: meta.tool_error ?? null, mode: meta.mode || "conversation",
    created_at: row.created_at, command_id: row.command_id ?? null,
    proposal_consumed_at: row.proposal_consumed_at ?? null,
    proposal_command_id: row.proposal_command_id ?? null,
    proposal_consumed: row.proposal_consumed_at != null,
    command_created: false, execution_performed: false, github_write_used: false,
    openai_used: !duplicate, database_write_used: !duplicate, access, safety: safety(!duplicate),
    memory: { saved: true, duplicate, status: "completed", conversation_id: conversationId,
      request_id: requestId, user_message_id: rows[0].id, assistant_message_id: row.id } });
}
async function persistentChat(auth, body, message) {
  if (!UUID.test(typeof body.conversation_id === "string" ? body.conversation_id : "") ||
      !UUID.test(typeof body.request_id === "string" ? body.request_id : "") ||
      Object.keys(body).some(key => !["message", "conversation_id", "request_id"].includes(key))) {
    return failure("معرفات المحادثة أو بيانات الطلب غير صالحة.", 400);
  }
  const conversationId = body.conversation_id.toLowerCase();
  const requestId = body.request_id.toLowerCase();
  const ids = { conversation_id: conversationId, request_id: requestId };
  const store = await createConversationStore(auth.supabase);
  let reservation;
  try {
    await store.recoverStaleRequests(conversationId);
    reservation = await store.reserveRequest({ conversationId, requestId, userContent: message });
  } catch {
    return failure("تعذر تأكيد حجز الطلب. تحقق من حالته قبل إعادة الإرسال.", 409,
      { memory: { ...ids, status: "unconfirmed", automatic_retry: false } });
  }
  if (reservation.reserved !== true) {
    if (reservation.duplicate === true && reservation.status === "completed") {
      return savedReply(store, conversationId, requestId, true);
    }
    return failure("الطلب موجود مسبقاً أو توجد معالجة معلقة. تحقق من الحالة دون إعادة الإرسال.", 409,
      { memory: { ...ids, status: reservation.status, automatic_retry: false }, openai_used: false });
  }
  const processingToken = reservation.processing_token;
  let attempted = false;
  try {
    const rows = await store.messages(conversationId);
    const history = rows.slice(-12).map(({ role, content }) => ({ role, content }));
    if (!getWalmBrainInfo().configured) throw new Error("Brain unavailable");
    attempted = true;
    const result = await askWalm({ message, history });
    if (result?.success !== true || typeof result.reply !== "string" || !result.reply.trim()) throw new Error("Invalid brain response");
    await store.completeRequest({ conversationId, requestId, processingToken,
      userContent: message, assistantContent: result.reply,
      proposal: result.proposal ?? null, metadata: metadataFor(result) });
    return await savedReply(store, conversationId, requestId, false);
  } catch (error) {
    // A lost completion response may hide a successful commit. Read before marking failure.
    try {
      const current = await store.getRequest(conversationId, requestId);
      if (current?.status === "completed") return await savedReply(store, conversationId, requestId, false);
    } catch { /* No authoritative confirmation yet. */ }
    let status = "unconfirmed";
    try {
      const outcome = await store.failRequest({ conversationId, requestId, processingToken,
        status: attempted ? "uncertain" : "failed" });
      status = outcome.status;
    } catch { /* Leave unresolved; stale recovery will handle processing. */ }
    console.error("Walm persistent chat error:", error?.name || "UnknownError");
    return failure("تعذر تأكيد اكتمال الطلب. تحقق من حالته؛ لن يعاد إرساله تلقائياً وقد تكون هناك تكلفة سابقة.", 503,
      { memory: { ...ids, status, automatic_retry: false, possible_previous_cost: attempted } });
  }
}
export async function POST(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin !== new URL(request.url).origin) return failure("مصدر الطلب غير مصرح به.", 403);
    const auth = await authorizeRequest();
    if (!auth.authorized) return failure(auth.error, auth.status);
    const contentType = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (contentType !== "application/json") return failure("نوع الطلب غير مدعوم.", 415);
    if (Number(request.headers.get("content-length") || 0) > MAX_REQUEST_BYTES) return failure("حجم الطلب أكبر من الحد المسموح.", 413);
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_REQUEST_BYTES) return failure("حجم الطلب أكبر من الحد المسموح.", 413);
    let body;
    try { body = JSON.parse(rawBody); } catch { return failure("بيانات الطلب غير صالحة.", 400); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return failure("بيانات الطلب غير صالحة.", 400);
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) return failure("اكتب رسالتك أولاً.", 400);
    if (message.length > MAX_MESSAGE_LENGTH) return failure("الرسالة طويلة جداً.", 400);
    // Reject detected secrets before reservation, hashing, model calls or storage.
    // Do not collapse distinct original messages into the same redacted hash.
    const protectedMessage = protectChatText(message);
    if (protectedMessage.redacted_count !== 0 || protectedMessage.content !== message) {
      return failure("تم رفض الرسالة لوجود بيانات حساسة محتملة. احذف الأسرار وأرسل رسالة جديدة.", 400,
        { openai_used: false, database_write_used: false, sensitive_content_rejected: true });
    }
    return await persistentChat(auth, body, protectedMessage.content);
  } catch (error) {
    console.error("Walm chat error:", { name: error?.name || "UnknownError", status: error?.status || null, code: error?.code || null });
    if (error?.status === 429) return failure("خدمة الذكاء الاصطناعي مشغولة أو بلغ الحساب حد الاستخدام.", 429);
    if (error?.name === "APIConnectionTimeoutError") return failure("تأخر رد والم. تحقق من الحالة قبل إعادة الطلب.", 504);
    return failure("تعذر الحصول على رد من والم حالياً.", 500);
  }
}

import { paidProviderBlockResponse } from "../../../lib/security/paid-providers";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { lazyClient } from "../../../lib/security/lazy-client";

export const runtime = "nodejs";
const supabase = lazyClient(() => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } }));
const RUNWAY_API_URL = "https://api.dev.runwayml.com";
const RUNWAY_VERSION = "2024-11-06";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const terminal = ["completed", "failed", "cancelled"];
const json = (body, status = 200) => NextResponse.json(body, { status });

async function updateVideoUsage(video, status, providerStatus, errorMessage = null) {
  try {
    if (!video.provider_task_id) return false;
    const { data, error } = await supabase.from("ai_usage").select("id,status,metadata")
      .eq("shop_id", video.shop_id).eq("product_id", video.product_id)
      .eq("provider", "runway").eq("operation", "video_generation")
      .contains("metadata", { video_id: video.id, provider_task_id: video.provider_task_id });
    if (error || data?.length !== 1) {
      console.warn("Video usage missing or ambiguous");
      return false;
    }
    const usage = data[0];
    if (terminal.includes(usage.status) && usage.status !== status) return false;
    const now = new Date().toISOString();
    const metadata = { ...usage.metadata, provider_status: providerStatus,
      final_status: status, completed_at: status === "completed" ? usage.metadata?.completed_at || now : usage.metadata?.completed_at || null,
      error_message: errorMessage };
    // Preserve original cost and credits, including null and zero.
    const { error: updateError } = await supabase.from("ai_usage").update({ status, metadata })
      .eq("id", usage.id).eq("status", usage.status);
    return !updateError;
  } catch { console.error("Video usage update failed"); return false; }
}

async function updateCurrentVideo(video, changes) {
  const { data, error } = await supabase.from("ad_videos").update({ ...changes, updated_at: new Date().toISOString() })
    .eq("id", video.id).eq("shop_id", video.shop_id).eq("provider_task_id", video.provider_task_id)
    .eq("status", video.status).select().maybeSingle();
  if (error) throw new Error("Video database update failed");
  return data;
}

function changed() { return json({ success: false, retryable: true, error: "تغيرت حالة الفيديو، يرجى تحديث الصفحة." }, 409); }

export async function POST(request) {
  const __paidBlock = paidProviderBlockResponse();
  if (__paidBlock) return __paidBlock;
  try {
    const cookieStore = await cookies();
    const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      cookies: { getAll: () => cookieStore.getAll(), setAll() {} },
    });
    const { data: { user }, error: authError } = await auth.auth.getUser();
    if (authError || !user) return json({ success: false, error: "يجب تسجيل الدخول أولاً." }, 401);
    let body;
    try { body = await request.json(); } catch { return json({ success: false, error: "طلب غير صالح." }, 400); }
    const videoId = body?.video_id;
    if (typeof videoId !== "string" || !UUID.test(videoId)) return json({ success: false, error: "معرّف الفيديو غير صالح." }, 400);
    const { data: video, error: videoError } = await supabase.from("ad_videos").select("*").eq("id", videoId).maybeSingle();
    if (videoError) throw new Error("Video lookup failed");
    if (!video) return json({ success: false, error: "الفيديو غير موجود." }, 404);
    const { data: shop, error: shopError } = await supabase.from("shops").select("id,owner_id").eq("id", video.shop_id).maybeSingle();
    if (shopError) throw new Error("Shop lookup failed");
    if (!shop || shop.owner_id !== user.id) return json({ success: false, error: "الفيديو غير موجود." }, 404);
    if (video.status === "completed" && video.video_url) {
      if (video.provider === "runway") await updateVideoUsage(video, "completed", "SUCCEEDED");
      return json({ success: true, status: "completed", video_url: video.video_url, already_completed: true });
    }
    if (["failed", "cancelled"].includes(video.status)) {
      if (video.provider === "runway" && ["FAILED", "CANCELLED"].includes(video.error_code)) await updateVideoUsage(video, video.status, video.error_code, video.error_message);
      return json({ success: true, status: video.status, error: video.error_message || null });
    }
    if (video.provider && video.provider !== "runway") return json({ success: true, status: video.status, message: "الفيديو يستخدم محركاً آخر." });
    if (process.env.VIDEO_GENERATION_ENABLED !== "true") return json({ success: true, status: video.status, engine_enabled: false, message: "محرك الفيديو غير مفعّل حالياً." });
    if (!video.provider_task_id || !UUID.test(video.provider_task_id)) return json({ success: false, error: "لا يوجد رقم مهمة صالح لمحرك الفيديو." }, 400);
    if (!process.env.RUNWAYML_API_SECRET) throw new Error("Runway configuration missing");
    const response = await fetch(`${RUNWAY_API_URL}/v1/tasks/${encodeURIComponent(video.provider_task_id)}`, {
      headers: { Authorization: `Bearer ${process.env.RUNWAYML_API_SECRET}`, "X-Runway-Version": RUNWAY_VERSION },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error("Provider status unavailable");
    const result = await response.json();
    const runwayStatus = String(result?.status || "").toUpperCase();
    if (["PENDING", "RUNNING", "THROTTLED"].includes(runwayStatus)) {
      const updated = await updateCurrentVideo(video, { status: "processing" });
      if (!updated) return changed();
      await updateVideoUsage(updated, "processing", runwayStatus);
      return json({ success: true, status: "processing", provider_status: runwayStatus, task_id: video.provider_task_id });
    }
    if (["FAILED", "CANCELLED"].includes(runwayStatus)) {
      const status = runwayStatus === "CANCELLED" ? "cancelled" : "failed";
      const errorMessage = status === "cancelled" ? "تم إلغاء إنشاء الفيديو." : "أبلغ محرك الفيديو عن فشل التوليد.";
      const updated = await updateCurrentVideo(video, { status, error_message: errorMessage, error_code: runwayStatus });
      if (!updated) return changed();
      await updateVideoUsage(updated, status, runwayStatus, errorMessage);
      return json({ success: true, status, provider_status: runwayStatus, error: errorMessage });
    }
    if (runwayStatus === "SUCCEEDED") {
      const outputUrl = Array.isArray(result.output) ? result.output[0] : result.output;
      if (typeof outputUrl !== "string") throw new Error("Missing output URL");
      const url = new URL(outputUrl);
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("Invalid output URL");
      const videoResponse = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(30000) });
      if (!videoResponse.ok || !videoResponse.body) throw new Error("Output download failed");
      const reader = videoResponse.body.getReader();
      const chunks = []; let size = 0;
      const maxBytes = 100 * 1024 * 1024;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > maxBytes) throw new Error("Output too large");
          chunks.push(Buffer.from(value));
        }
      } finally { await reader.cancel().catch(() => {}); }
      if (!size) throw new Error("Empty output");
      const videoBuffer = Buffer.concat(chunks, size);
      // Separate attempts so a stale request cannot overwrite another task's file.
      const filePath = `${video.shop_id}/${video.product_id}/${video.id}/${video.provider_task_id}.mp4`;
      const { error: uploadError } = await supabase.storage.from("ad-videos").upload(filePath, videoBuffer, { contentType: "video/mp4", cacheControl: "31536000", upsert: true });
      if (uploadError) throw new Error("Output upload failed");
      const { data: publicUrlData } = supabase.storage.from("ad-videos").getPublicUrl(filePath);
      if (!publicUrlData?.publicUrl) throw new Error("Missing storage URL");
      const now = new Date().toISOString();
      const completed = await updateCurrentVideo(video, { video_url: publicUrlData.publicUrl, status: "completed", generated_at: now, completed_at: now, error_message: null, error_code: null });
      if (!completed) return changed();
      await updateVideoUsage(completed, "completed", runwayStatus);
      return json({ success: true, status: "completed", video_url: completed.video_url, task_id: video.provider_task_id });
    }
    return json({ success: true, status: video.status, provider_status: runwayStatus, message: "تم استلام حالة غير متوقعة من محرك الفيديو." });
  } catch {
    // Transport/storage errors do not prove generation failed. Never refund or overwrite status here.
    console.error("VIDEO STATUS CHECK FAILED");
    return json({ success: false, retryable: true, error: "تعذر فحص أو حفظ الفيديو مؤقتاً. يرجى إعادة فحص الحالة دون إنشاء فيديو جديد." }, 503);
  }
}

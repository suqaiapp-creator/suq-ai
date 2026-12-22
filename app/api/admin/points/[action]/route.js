import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { buildCall } from "../../../../../lib/admin/points-api";

/*
 * واجهة نقاط الإدارة (مرحلة B): تتحقق من المدخلات وتستدعي دوال DB بجلسة المستخدم نفسه (auth.uid محفوظ، بلا service key).
 * DB هو المرجع الوحيد للصلاحيات والسقوف والتكرار: استدعاء الدوال مباشرةً لا يتجاوز شيئاً.
 * الأفعال: adjust | decide | cancel | permissions
 */
export const runtime = "nodejs";

const json = (data, status = 200) => NextResponse.json(data, { status });
/* تقييد معدل بسيط داخل النسخة (best-effort فقط؛ الحماية الحقيقية في DB) */
const hits = globalThis.__zahlaPointsHits || (globalThis.__zahlaPointsHits = new Map());
function limited(userId) {
  const now = Date.now();
  const arr = (hits.get(userId) || []).filter((t) => now - t < 60_000);
  if (arr.length >= 30) { hits.set(userId, arr); return true; }
  arr.push(now); hits.set(userId, arr);
  return false;
}

export async function POST(request, { params }) {
  try {
    const { action } = await params;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return json({ ok: false, code: "server_config" }, 500);

    const cookieStore = await cookies();
    const supabase = createServerClient(url, key, { cookies: { getAll: () => cookieStore.getAll(), setAll() {} } });
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return json({ ok: false, code: "unauthenticated" }, 401);
    if (limited(user.id)) return json({ ok: false, code: "rate_limited" }, 429);

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return json({ ok: false, code: "invalid_input" }, 400);
    const call = buildCall(action, body);
    if (!call) return json({ ok: false, code: "invalid_input" }, 400);

    const { data, error } = await supabase.rpc(call[0], call[1]);
    if (error) {
      /* رفض DB (صلاحية/حالة) أو خطأ مؤقت: لا نسرّب تفاصيل داخلية؛ الرسالة العربية من DB آمنة للعرض */
      const msg = typeof error.message === "string" && /[\u0600-\u06FF]/.test(error.message) ? error.message.slice(0, 200) : "تعذر تنفيذ الطلب.";
      return json({ ok: false, code: "rpc_error", error: msg }, 502);
    }
    return json(data ?? { ok: false, code: "empty" });
  } catch {
    return json({ ok: false, code: "server_error" }, 500);
  }
}

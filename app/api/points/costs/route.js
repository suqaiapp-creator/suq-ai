import { NextResponse } from "next/server";
import { rateLimit, tooManyRequests } from "../../../../lib/security/rate-limit";
import { merchantCtxLite, admin } from "../../../../lib/products/server";

/* قراءة فقط: أسعار العمليات النشطة (المفتاح الثابت والاسم والتكلفة فقط) لتاجر مسجَّل وحسابه نشط. لا حقول داخلية ولا مفتاح خدمة في الاستجابة. */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const c = await merchantCtxLite();
    if (!c.user) return NextResponse.json({ ok: false }, { status: c.status });
    const limit = rateLimit(`costs:${c.user.id}`, { limit: 30, windowMs: 60_000 });
    if (!limit.ok) return tooManyRequests(NextResponse, limit.retryAfter);
    const { data, error } = await admin.from("point_operations").select("operation_key, name, points_cost").eq("status", "active").order("created_at", { ascending: true });
    if (error) return NextResponse.json({ ok: false }, { status: 500 });
    return NextResponse.json({ ok: true, ops: (data || []).map((o) => ({ operation_key: String(o.operation_key || ""), name: String(o.name || ""), points_cost: Number(o.points_cost || 0) })) });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { rateLimit, tooManyRequests } from "../../../../lib/security/rate-limit";
import { merchantCtx, logProductEvent, cleanSource } from "../../../../lib/products/server";
import { cleanFields, imageUrlOk, detUuid, UUID_RE } from "../../../../lib/products/pure";

/*
 * إضافة منتج من الخادم بجلسة التاجر (RLS وTriggers السلامة تعمل كما هي)، ثم تسجيل الحدث بعد النجاح الفعلي.
 * العميل يرسل فقط: request_id + fields (قائمة بيضاء) + image_url (داخل مجلد المستخدم) + source.
 * الثوابت (المتجر، حالة التحقق والذكاء والسلامة) تُضبط هنا ولا تُقبل من العميل.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const no = (error, status = 400) => NextResponse.json({ ok: false, error }, { status });

export async function POST(req) {
  try {
    const ctx = await merchantCtx();
    if (!ctx.supabase) return no(ctx.error, ctx.status);
    const { supabase, user, shop } = ctx;
    const limit = rateLimit(`prod-create:${user.id}`, { limit: 20, windowMs: 60_000 });
    if (!limit.ok) return tooManyRequests(NextResponse, limit.retryAfter);

    let body; try { body = await req.json(); } catch { return no("bad_request"); }
    const requestId = String(body?.request_id || "");
    if (!UUID_RE.test(requestId)) return no("bad_request");
    const f = cleanFields(body?.fields, { requireName: true });
    if (f.error) return no(f.error);
    const img = imageUrlOk(body?.image_url, process.env.NEXT_PUBLIC_SUPABASE_URL, user.id);
    if (!img.ok) return no("bad_image");

    const id = detUuid("product", user.id, requestId);
    const row = {
      ...f.row, id, shop_id: shop.id, image_url: img.url,
      currency: f.row.currency || shop.currency || "AED", product_type: f.row.product_type || "local",
      verification_status: "unverified", ai_status: "pending", safety_status: "clear", safety_level: "low",
    };
    const SEL = "id, name, price, category, image_url, product_type";
    let { data: product, error } = await supabase.from("products").insert(row).select(SEL).single();
    let deduped = false;
    if (error) {
      if (error.code === "23505") {
        // نفس request_id أُرسل من قبل (إعادة إرسال/تزامن): نرجع المنتج الموجود دون إنشاء ولا تسجيل ثانٍ
        const { data: ex } = await supabase.from("products").select(SEL).eq("id", id).eq("shop_id", shop.id).maybeSingle();
        if (!ex) return no("duplicate", 409);
        product = ex; deduped = true;
      } else {
        return no(error.code === "42501" ? "forbidden" : "save_failed", error.code === "42501" ? 403 : 400);
      }
    }
    if (deduped) return NextResponse.json({ ok: true, deduped: true, product });
    const log = await logProductEvent({ action: "create_product", user, shop, product, requestId, source: cleanSource(body?.source) });
    return NextResponse.json({ ok: true, product, logged: log.ok });
  } catch {
    return no("server_error", 500);
  }
}

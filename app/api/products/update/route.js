import { NextResponse } from "next/server";
import { rateLimit, tooManyRequests } from "../../../../lib/security/rate-limit";
import { merchantCtx, logProductEvent, cleanSource } from "../../../../lib/products/server";
import { cleanFields, UUID_RE } from "../../../../lib/products/pure";

/*
 * تعديل منتج من الخادم بجلسة التاجر (RLS وTriggers السلامة تعمل كما هي). يُسجَّل الحدث فقط إذا عُدِّل صف فعلاً.
 * لا يغيّر الصورة ولا حالة التحقق/السلامة/الذكاء (كما كان). العميل يرسل: request_id + product_id + fields + source.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const no = (error, status = 400) => NextResponse.json({ ok: false, error }, { status });

export async function POST(req) {
  try {
    const ctx = await merchantCtx();
    if (!ctx.supabase) return no(ctx.error, ctx.status);
    const { supabase, user, shop } = ctx;
    const limit = rateLimit(`prod-update:${user.id}`, { limit: 30, windowMs: 60_000 });
    if (!limit.ok) return tooManyRequests(NextResponse, limit.retryAfter);

    let body; try { body = await req.json(); } catch { return no("bad_request"); }
    const requestId = String(body?.request_id || ""), productId = String(body?.product_id || "");
    if (!UUID_RE.test(requestId) || !UUID_RE.test(productId)) return no("bad_request");
    const f = cleanFields(body?.fields, { requireName: true });
    if (f.error) return no(f.error);

    const upd = { ...f.row, currency: f.row.currency || shop.currency || "AED", product_type: f.row.product_type || "local", updated_at: new Date().toISOString() };
    const { data: product, error } = await supabase.from("products").update(upd).eq("id", productId).eq("shop_id", shop.id).select("id, name, product_type").maybeSingle();
    if (error) return no(error.code === "42501" ? "forbidden" : "save_failed", error.code === "42501" ? 403 : 400);
    if (!product) return no("not_found", 404);   // لم يُعدَّل أي صف (غير موجود أو ليس منتج هذا التاجر): لا تسجيل
    const log = await logProductEvent({ action: "update_product", user, shop, product, requestId, source: cleanSource(body?.source) });
    return NextResponse.json({ ok: true, logged: log.ok, ...(log.deduped ? { deduped: true } : {}) });
  } catch {
    return no("server_error", 500);
  }
}

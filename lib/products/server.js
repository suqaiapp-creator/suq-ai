import "server-only";
import { createClient } from "@supabase/supabase-js";
import { userClient } from "../supabase/server-user";
import { lazyClient } from "../security/lazy-client";
import { detUuid } from "./pure";

/* مفتاح الخدمة يُستخدم هنا لكتابة سجل النشاط فقط، ولا يُستخدم أبداً لكتابة المنتجات (تُكتب بجلسة التاجر فتبقى RLS وTriggers الحماية سارية). */
export const admin = lazyClient(() => createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
));

/** هوية التاجر من الجلسة + حالة الحساب + متجره بالملكية. لا يقبل أي هوية من العميل. */
export async function merchantCtx() {
  const supabase = await userClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { status: 401, error: "unauthorized" };
  const { data: prof } = await supabase.from("profiles").select("account_status").eq("id", user.id).maybeSingle();
  if (prof?.account_status && prof.account_status !== "active") return { status: 403, error: "forbidden" };
  const { data: shop } = await supabase.from("shops").select("id, currency").eq("owner_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (!shop) return { status: 400, error: "no_shop" };
  return { supabase, user, shop };
}

/** جلسة + حالة الحساب فقط (بلا اشتراط متجر). */
export async function merchantCtxLite() {
  const supabase = await userClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { status: 401 };
  const { data: prof } = await supabase.from("profiles").select("account_status").eq("id", user.id).maybeSingle();
  if (prof?.account_status && prof.account_status !== "active") return { status: 403 };
  return { user };
}

const TEXT = { create_product: "تمت إضافة المنتج", update_product: "تم تعديل المنتج" };
const SOURCES = new Set(["add_form", "create_flow", "edit_form"]);
export const cleanSource = (s) => (SOURCES.has(s) ? s : null);

/**
 * يُستدعى فقط بعد نجاح عملية المنتج الفعلية في هذا الطلب نفسه.
 * التكرار: معرّف السجل حتمي من (action, user, request_id) فالمفتاح الأساسي يمنع السجل المزدوج ذرياً،
 * حتى مع الطلبات المتزامنة أو إعادة الإرسال. المستخدم والمتجر والوصف والبيانات كلها تُبنى هنا.
 */
export async function logProductEvent({ action, user, shop, product, requestId, source }) {
  const base = {
    user_id: user.id, shop_id: shop.id, action, entity_type: "product", entity_id: product.id,
    description: `${TEXT[action]}: ${String(product.name || "").slice(0, 120)}`,
    metadata: { product_id: product.id, product_name: product.name || null, product_type: product.product_type || null, request_id: requestId, ...(source ? { source } : {}) },
  };
  const id = detUuid(`log:${action}`, user.id, requestId);
  const { error } = await admin.from("activity_logs").insert({ id, ...base });
  if (!error) return { ok: true };
  if (error.code === "23505") return { ok: true, deduped: true };
  if (error.code === "22P02" || error.code === "42804") {
    // احتياط فقط إن لم يكن id من نوع uuid: فحص ثم إدراج (غير ذري، أضعف من الأصل)
    const { data: ex } = await admin.from("activity_logs").select("id").eq("user_id", user.id).eq("action", action).eq("entity_id", product.id).contains("metadata", { request_id: requestId }).limit(1);
    if (ex && ex.length) return { ok: true, deduped: true };
    const r2 = await admin.from("activity_logs").insert(base);
    return r2.error ? { ok: false } : { ok: true };
  }
  return { ok: false };
}

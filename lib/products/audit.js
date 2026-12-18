/* سجل تدقيق المنتجات (منطق قابل للاختبار بدون Next؛ يُحقن db = عميل الخدمة). لا يمسّ قاعدة البيانات أو RLS.
   - معرّف السجل حتمي من (action, user, request_id) فالمفتاح الأساسي يمنع المزدوج حتى مع التزامن.
   - عند 23505 لا يُعدّ النجاح إلا بعد قراءة السجل الموجود ومطابقته (المستخدم، المتجر، الإجراء، المنتج، request_id).
   - استعادة السجل المفقود (recovered) تبني السجل من صف المنتج الأصلي في القاعدة، لا من بيانات الطلب اللاحق. */
import { detUuid } from "./pure.js";

const TEXT = { create_product: "تمت إضافة المنتج", update_product: "تم تعديل المنتج" };

export async function logProductEvent({ db, action, user, shop, product, requestId, source, recovered = false }) {
  const base = {
    user_id: user.id, shop_id: shop.id, action, entity_type: "product", entity_id: product.id,
    description: `${TEXT[action]}: ${String(product.name || "").slice(0, 120)}`,
    metadata: { product_id: product.id, product_name: product.name || null, product_type: product.product_type || null, request_id: requestId, ...(source ? { source } : {}), ...(recovered ? { recovered: true } : {}) },
  };
  const id = detUuid(`log:${action}`, user.id, requestId);
  const { error } = await db.from("activity_logs").insert({ id, ...base });
  if (!error) return { ok: true, ...(recovered ? { recovered: true } : {}) };
  if (error.code === "23505") {
    const { data: ex } = await db.from("activity_logs").select("id, user_id, shop_id, action, entity_id, metadata").eq("id", id).maybeSingle();
    const same = ex && String(ex.user_id) === String(user.id) && String(ex.shop_id) === String(shop.id) && ex.action === action
      && String(ex.entity_id) === String(product.id) && ex.metadata?.request_id === requestId;
    return same ? { ok: true, deduped: true } : { ok: false, conflict: true };
  }
  if (error.code === "22P02" || error.code === "42804") {
    // احتياط فقط إن لم يكن id من نوع uuid: فحص ثم إدراج (غير ذري، أضعف من الأصل)
    const { data: ex } = await db.from("activity_logs").select("id").eq("user_id", user.id).eq("action", action).eq("entity_id", product.id).contains("metadata", { request_id: requestId }).limit(1);
    if (ex && ex.length) return { ok: true, deduped: true };
    const r2 = await db.from("activity_logs").insert(base);
    return r2.error ? { ok: false } : { ok: true };
  }
  return { ok: false };
}

/* فرع deduped في إنشاء المنتج: المنتج موجود (نفس request_id). يُرجَع المنتج الأصلي كما هو دون إنشاء،
   ويُستعاد سجل create_product إن كان مفقوداً. الملكية: المعرّف مشتق حتمياً من (المستخدم، request_id) ويُقرأ بجلسة التاجر داخل متجره. */
export async function resolveDeduped({ supabase, db, user, shop, id, sel, requestId, source }) {
  if (id !== detUuid("product", user.id, requestId)) return { ok: false, status: 409, error: "duplicate" };
  const { data: product } = await supabase.from("products").select(sel).eq("id", id).eq("shop_id", shop.id).maybeSingle();
  if (!product) return { ok: false, status: 409, error: "duplicate" };
  const log = await logProductEvent({ db, action: "create_product", user, shop, product, requestId, source, recovered: true });
  return { ok: true, product, logged: !!log.ok };
}

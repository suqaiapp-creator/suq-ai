/* حسم نتيجة طلب الإنشاء المجهولة وتجنّب المنتج المكرر.
   القاعدة: request_id يبقى ثابتاً طوال "العملية" حتى النجاح المؤكد، مهما تغيّرت بيانات النموذج.
   - الخادم يمنع الإنشاء المزدوج بمفتاح أساسي حتمي من (user, request_id): إعادة الإرسال إمّا تُنشئ أو تُرجع الموجود (deduped).
   - إن رجع deduped وكانت البيانات قد تغيّرت بين المحاولات (sent.length>1) فالمنتج الموجود قد يحمل بيانات قديمة،
     فيُحدَّث عبر /api/products/update بنفس بيانات النموذج الحالية بدل إنشاء منتج ثانٍ.
   - الصورة لا تُحدَّث بعد الإنشاء (لا يوجد مسار لذلك): إن بقي المنتج بصورة سابقة يُرجَع imageKept=true.
   - فشل التحديث لا يُنشئ شيئاً؛ يبقى state.needUpdate فتُعاد محاولة التحديث وحده. */
import { postJson as defaultPost, fingerprint } from "./net.js";
import { hash } from "./pending.js";

/* دلالات الاستجابة الفعلية لمسار /api/products/create (راجع الكود): كل الردود 400/401/403/404/429 تُرجَع قبل الإدراج أو بعد فشله الصريح
   (bad_request، name_required، bad_image، save_failed على خطأ إدراج، forbidden 42501، rate-limit، لا متجر) => لم يُنشأ منتج.
   409 duplicate (23505 ثم تعذّر قراءة الصف) و5xx و408 و502-504 وأي حالة غير مألوفة => نتيجة مجهولة. offline => لم يُرسل شيء. */
export const DEFINITE_STATUSES = [400, 401, 403, 404, 422, 429];
export const isUnknown = (r) => r.kind === "offline" ? false : r.kind === "http" ? !DEFINITE_STATUSES.includes(r.status) : true;

export const newOp = (gen = () => crypto.randomUUID()) => ({ rid: gen(), sent: [], productId: null, needUpdate: false, updRid: null, gen });

export async function runCreate(state, { fields, imageUrl, source }, { post = defaultPost, onState = () => {} } = {}) {
  const fp = hash(fingerprint(fields));   // بصمة فقط: لا يُحفظ نص البيانات
  let product = null, imageKept = false;
  if (!state.needUpdate) {
    if (!state.sent.includes(fp)) state.sent.push(fp);
    onState(state);   // يُحفظ قبل الإرسال لتغطية إعادة تحميل الصفحة أثناء الطلب
    const r = await post("/api/products/create", { request_id: state.rid, fields, image_url: imageUrl, source });
    if (r.kind !== "ok" || !r.out?.product) { const unknown = isUnknown(r); return { status: "error", kind: r.kind === "http" ? (unknown ? "server_unknown" : "server") : r.kind, unknown }; }
    product = r.out.product;
    imageKept = !!(r.out.deduped && imageUrl && product.image_url !== imageUrl);
    if (!(r.out.deduped && state.sent.length > 1)) return { status: "done", product, imageKept, updated: false, logged: r.out.logged };
    state.productId = product.id; state.product = product; state.needUpdate = true; state.imageKept = imageKept;
  }
  // تحديث المنتج الموجود ببيانات النموذج الحالية
  state.updRid = state.updRid || state.gen();
  onState(state);
  const u = await post("/api/products/update", { request_id: state.updRid, product_id: state.productId, fields, source });
  if (u.kind !== "ok") return { status: "error", kind: u.kind === "http" ? "server" : u.kind, unknown: false, phase: "update" };
  return { status: "done", product: product || state.product || { id: state.productId }, imageKept: !!state.imageKept, updated: true };
}

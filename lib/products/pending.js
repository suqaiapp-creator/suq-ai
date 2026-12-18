/* استمرارية request_id لعملية إنشاء منتج غير محسومة عبر sessionStorage (لكل تبويب).
   - المفتاح مرتبط بالمستخدم والمتجر ومسار الإنشاء (add_form | create_flow) ويُتحقَّق منها داخل القيمة أيضاً.
   - لا يُخزَّن شيء حساس: لا رموز مصادقة ولا مفاتيح ولا صور ولا نص المنتج؛ فقط request_id وبصمات (hash) للبيانات المرسلة
     ومعرّف المنتج المنشأ وحالة التحديث ورابط الصورة العام المرفوعة وبصمة الملف (اسم/حجم/تاريخ تعديل).
   - لا ضمان بعد إغلاق التبويب نهائياً (sessionStorage يُمسح)، ولا في بعض أوضاع التصفح الخاص: عندها نعمل بالذاكرة فقط.
   - الاستعادة لا تُرسل شيئاً تلقائياً: تُعلَّم العملية restored وتنتظر قرار المستخدم. */
const PREFIX = "zahla:pending-create:v1:";
const TTL_MS = 12 * 3600 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FLOWS = ["add_form", "create_flow"];

/* بصمة غير تشفيرية (مقارنة تساوي فقط) */
export function hash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
export const fileSig = (f) => (f ? `${f.name}:${f.size}:${f.lastModified}` : "");

export function safeStorage() {
  try { return typeof window !== "undefined" ? window.sessionStorage || null : null; } catch { return null; }
}
const keyOf = (c) => `${PREFIX}${c.uid}:${c.sid}:${c.flow}`;
const okCtx = (c) => !!(c && c.uid && c.sid && FLOWS.includes(c.flow));

export function savePending(storage, ctx, op, up, now = Date.now()) {
  if (!storage || !okCtx(ctx) || !op) return false;
  try {
    storage.setItem(keyOf(ctx), JSON.stringify({
      v: 1, uid: ctx.uid, sid: ctx.sid, flow: ctx.flow, ts: now,
      rid: op.rid, sent: op.sent, productId: op.productId || null, needUpdate: !!op.needUpdate, updRid: op.updRid || null, imageKept: !!op.imageKept,
      up: up && up.url && up.sig ? { sig: String(up.sig), url: String(up.url) } : null,
    }));
    return true;
  } catch { return false; }
}
export function clearPending(storage, ctx) {
  if (!storage || !okCtx(ctx)) return;
  try { storage.removeItem(keyOf(ctx)); } catch {}
}
/* يعيد { op, up } أو null. أي قيمة تالفة/قديمة/لسياق آخر تُتجاهل وتُحذف. */
export function loadPending(storage, ctx, mkOp, now = Date.now()) {
  if (!storage || !okCtx(ctx)) return null;
  try {
    const raw = storage.getItem(keyOf(ctx)); if (!raw) return null;
    const d = JSON.parse(raw);
    const valid = d && d.v === 1 && d.uid === ctx.uid && d.sid === ctx.sid && d.flow === ctx.flow && UUID.test(String(d.rid))
      && Array.isArray(d.sent) && d.sent.every((x) => typeof x === "string") && now - Number(d.ts) < TTL_MS && now >= Number(d.ts) - 60000
      && (!d.productId || UUID.test(String(d.productId))) && (!d.updRid || UUID.test(String(d.updRid)));
    if (!valid) { storage.removeItem(keyOf(ctx)); return null; }
    const op = mkOp();
    Object.assign(op, { rid: d.rid, sent: d.sent, productId: d.productId || null, needUpdate: !!d.needUpdate, updRid: d.updRid || null, imageKept: !!d.imageKept, restored: true });
    return { op, up: d.up && typeof d.up.sig === "string" && typeof d.up.url === "string" ? d.up : null };
  } catch { try { storage.removeItem(keyOf(ctx)); } catch {} return null; }
}

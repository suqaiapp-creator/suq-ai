/* مساعدات واجهة النقاط (B4): استدعاء المسار الآمن، رسائل الأخطاء، تصنيف الحركات، التواريخ والتكاليف */
export const AED_RATE = 3.6725; // ربط الدرهم بالدولار (تحويل تقريبي ثابت)
const MSG = {
  permission_denied: ["ليس لديك صلاحية لهذه العملية.", "You do not have permission for this operation."],
  per_op_cap_exceeded: ["العملية تتجاوز سقف العملية الواحدة.", "The operation exceeds the per-operation cap."],
  daily_cap_exceeded: ["العملية تتجاوز السقف اليومي.", "The operation exceeds the daily cap."],
  insufficient_balance: ["الرصيد غير كافٍ للخصم.", "Insufficient balance for the deduction."],
  self_adjust_forbidden: ["لا يُسمح بتعديل رصيدك الشخصي.", "Adjusting your own balance is not allowed."],
  idempotency_key_reused: ["تعذر التنفيذ: افتح النافذة من جديد وأعد المحاولة.", "Could not execute: reopen the dialog and try again."],
  target_invalid: ["حساب التاجر غير نشط أو غير موجود.", "The merchant account is inactive or missing."],
  shop_mismatch: ["المتجر لا يخص هذا التاجر.", "The shop does not belong to this merchant."],
  expired: ["انتهت صلاحية الطلب (7 أيام).", "The request has expired (7 days)."],
  not_pending: ["الطلب لم يعد معلقاً.", "The request is no longer pending."],
  self_approval_forbidden: ["لا يمكنك الموافقة على طلبك الخاص.", "You cannot approve your own request."],
  not_approval_request: ["هذا الطلب لا يحتاج موافقة.", "This request does not need approval."],
  rate_limited: ["محاولات كثيرة، انتظر دقيقة ثم أعد المحاولة.", "Too many attempts; wait a minute and retry."],
  unauthenticated: ["انتهت الجلسة، سجّل الدخول من جديد.", "Session expired; sign in again."],
  invalid_input: ["البيانات غير صالحة.", "Invalid input."],
};
export const errText = (code, lang, fallback) => { const m = MSG[code]; return m ? m[lang === "en" ? 1 : 0] : fallback || (lang === "en" ? "The operation could not be completed." : "تعذر تنفيذ العملية."); };

/* يستدعي مسار /api/admin/points/<action>. network=true عند فشل الاتصال (يُبقى مفتاح التكرار لإعادة المحاولة بأمان) */
export async function callPoints(action, body) {
  try {
    const r = await fetch(`/api/admin/points/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => null);
    if (!data) return { network: true };
    return { network: false, httpOk: r.ok, data };
  } catch { return { network: true }; }
}

/* تصنيف حركة السجل بالاعتماد على حقولها فقط؛ ما لا يُعرف يبقى "unclassified" ولا يُخمَّن */
export function classifyTx(x) {
  const op = String(x.operation || "").toLowerCase(), rt = String(x.reference_type || "").toLowerCase(), pv = String(x.provider || "").toLowerCase();
  if (rt === "admin_adjustment" || op === "admin_adjustment") return "admin";
  if (/refund/.test(op) || /refund/.test(rt) || x.metadata?.refund === true) return "refund";
  if (/welcome|bonus|free|gift|signup/.test(op) || /welcome|bonus|free|gift/.test(rt)) return "free";
  if (x.type === "credit" && /stripe|paypal|tap|payment|checkout|purchase/.test(pv + op + rt)) return "purchased";
  if (x.type === "debit") return "usage";
  return "unclassified";
}
export const CLASS_LABEL = {
  admin: ["إدارية", "Administrative"], refund: ["مستردة", "Refunded"], free: ["مجانية/ترحيبية", "Free/welcome"], purchased: ["مشتراة", "Purchased"], usage: ["استهلاك خدمات", "Service usage"], unclassified: ["غير مصنّفة", "Unclassified"],
};
export const OP_STATUS_OK = ["success", "succeeded", "completed", "ok", "done", "generated"];
export const OP_STATUS_BAD = ["failed", "error", "failure", "rejected", "cancelled"];
/* مفاتيح الفترات (بتوقيت دبي) */
export function bucketKey(dateStr, bucket) {
  const d = new Date(new Date(dateStr).toLocaleString("en-US", { timeZone: "Asia/Dubai" }));
  const p = (n) => String(n).padStart(2, "0");
  if (bucket === "month") return `${d.getFullYear()}-${p(d.getMonth() + 1)}`;
  if (bucket === "week") { const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day); }
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function buckets(bucket, lang) {
  const out = []; const loc = lang === "en" ? "en-US" : "ar-AE"; const now = new Date();
  const n = bucket === "day" ? 30 : 12;
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now);
    if (bucket === "day") d.setDate(d.getDate() - i); else if (bucket === "week") d.setDate(d.getDate() - i * 7); else d.setMonth(d.getMonth() - i, 1);
    const key = bucketKey(d.toISOString(), bucket);
    const label = bucket === "month" ? d.toLocaleDateString(loc, { month: "short", year: "2-digit" }) : d.toLocaleDateString(loc, { month: "short", day: "numeric" });
    const full = bucket === "month" ? d.toLocaleDateString(loc, { month: "long", year: "numeric" }) : bucket === "week" ? (lang === "en" ? "Week of " : "أسبوع ") + d.toLocaleDateString(loc, { month: "long", day: "numeric" }) : d.toLocaleDateString(loc, { weekday: "long", month: "long", day: "numeric" });
    if (!out.find((o) => o.key === key)) out.push({ key, label, full, value: 0 });
  }
  return out;
}
export const usd = (n) => (n == null ? null : `$${Number(n).toFixed(4)}`);
export const aed = (n) => (n == null ? null : `${(Number(n) * AED_RATE).toFixed(4)} AED`);
/* قراءة كل الصفوف بصفحات 1000 حتى حد أقصى؛ يعيد {rows, partial} */
export async function fetchAll(makeQuery, max = 5000) {
  let rows = []; let from = 0;
  while (rows.length < max) {
    const r = await makeQuery().range(from, from + 999);
    if (r.error) return { error: r.error, rows: null };
    rows = rows.concat(r.data || []);
    if (!r.data || r.data.length < 1000) return { rows, partial: false };
    from += 1000;
  }
  return { rows, partial: true };
}

// ترجمة أسماء العمليات والحالات (المفاتيح الخام تبقى كاحتياط، أسماء التجار لا تُترجم)
const OPS = {
  admin_adjustment: ["تعديل إداري", "Admin adjustment"], welcome_bonus: ["مكافأة ترحيب", "Welcome bonus"], points_purchase: ["شراء نقاط", "Points purchase"],
  generate_video: ["توليد فيديو", "Video generation"], generate_design: ["توليد تصميم", "Design generation"], generate_image: ["توليد صورة", "Image generation"],
  marketing_copy: ["نص تسويقي", "Marketing copy"], voice_over: ["تعليق صوتي", "Voice-over"], analyze: ["تحليل منتج", "Product analysis"], video: ["فيديو", "Video"], tts: ["صوت", "Voice"], cutout: ["إزالة الخلفية", "Background removal"],
  refund_video: ["استرداد فيديو", "Video refund"], refund_design: ["استرداد تصميم", "Design refund"],
};
export function opLabel(op, lang) {
  if (!op) return "—"; const k = String(op); const e = OPS[k] || (k.startsWith("refund_") ? [`استرداد ${(OPS[k.slice(7)] || [k.slice(7)])[0]}`, `Refund: ${(OPS[k.slice(7)] || [k.slice(7), k.slice(7)])[1] || k.slice(7)}`] : null);
  return e ? e[lang === "en" ? 1 : 0] : k;
}
const STS = { success: ["ناجحة", "Success"], succeeded: ["ناجحة", "Success"], completed: ["مكتملة", "Completed"], ok: ["ناجحة", "Success"], done: ["مكتملة", "Done"], generated: ["ناجحة", "Success"], failed: ["فاشلة", "Failed"], error: ["خطأ", "Error"], failure: ["فاشلة", "Failed"], rejected: ["مرفوضة", "Rejected"], cancelled: ["ملغاة", "Cancelled"], pending: ["معلقة", "Pending"], processing: ["قيد التنفيذ", "Processing"] };
export function stLabel(st, lang) { const e = STS[String(st || "").toLowerCase()]; return e ? e[lang === "en" ? 1 : 0] : st || "—"; }
export const PROVIDERS = { openai: "OpenAI", runway: "Runway", piper: "Piper", suq_ai_admin: "Admin" };

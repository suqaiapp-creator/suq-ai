// فحص: الوضع الافتراضي = ممنوع. إن وُجد مفتاح مزود مدفوع بينما السماح الصريح غير مفعّل → فشل البناء.
export const PAID_KEY_NAMES = ["OPENAI_API_KEY", "RUNWAYML_API_SECRET", "RUNWAY_API_KEY", "RUNWAY_API_SECRET"];

export function checkPaidProviders(env) {
  const out = { info: [], warnings: [], errors: [] };
  const forced = String(env.ZAHLA_DISABLE_PAID_PROVIDERS || "") === "1";
  const allowed = !forced && String(env.ZAHLA_ALLOW_PAID_PROVIDERS || "") === "1";
  if (allowed) {
    out.warnings.push("ZAHLA_ALLOW_PAID_PROVIDERS=1 مفعّل: الخدمات المدفوعة مسموحة (بموافقة المالك فقط).");
    return out;
  }
  for (const n of PAID_KEY_NAMES) {
    if (String(env[n] || "").trim()) out.errors.push(`${n}: يوجد مفتاح مزود مدفوع بينما الخدمات المدفوعة غير مسموحة. احذف المفتاح أو فعّل ZAHLA_ALLOW_PAID_PROVIDERS=1 بموافقة المالك.`);
  }
  if (!out.errors.length) out.info.push("الخدمات المدفوعة ممنوعة افتراضياً، ولا مفاتيح مدفوعة في هذه البيئة.");
  return out;
}

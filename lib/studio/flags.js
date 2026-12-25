/*
 * مفتاح إتاحة محرك الوصفات لكل التجار (IM-4). آمن افتراضياً:
 *  - ZAHLA_MERCHANT_RECIPES=1 → مفعّل،  =0 → مغلق صراحةً.
 *  - غير مضبوط: مفعّل فقط في بيئة Preview/التطوير (VERCEL_ENV=preview أو NODE_ENV=development)، ومغلق في Production وأي بيئة أخرى.
 * لا يمس الصلاحيات: يقرر الخادم، والواجهة تقرأ النتيجة من /api/capabilities.
 */
export function merchantRecipesEnabled(env = process.env) {
  const v = String(env.ZAHLA_MERCHANT_RECIPES ?? "").trim().toLowerCase();
  if (v === "1" || v === "true") return true;
  if (v === "0" || v === "false") return false;
  return env.VERCEL_ENV === "preview" || env.NODE_ENV === "development";
}

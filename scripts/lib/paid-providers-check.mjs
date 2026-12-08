// فحص بيئة الاختبار: لا مفاتيح مزودين مدفوعين، والحارس مفعّل. لا يؤثر على الإنتاج (فرع main).
export const TEST_BRANCH = "zahla-final-test";
export const PAID_KEY_NAMES = ["OPENAI_API_KEY", "RUNWAYML_API_SECRET", "RUNWAY_API_KEY", "RUNWAY_API_SECRET"];

export function checkPaidProviders(env) {
  const out = { info: [], warnings: [], errors: [] };
  const flag = String(env.ZAHLA_DISABLE_PAID_PROVIDERS || "") === "1";
  const testBranch = String(env.VERCEL_GIT_COMMIT_REF || "") === TEST_BRANCH;
  if (!flag && !testBranch) { out.info.push("ليست بيئة الاختبار: لا قيود على المزودين."); return out; }
  for (const n of PAID_KEY_NAMES) {
    if (String(env[n] || "").trim()) out.errors.push(`${n}: يوجد مفتاح مزود مدفوع في بيئة الاختبار. احذفه من إعدادات Vercel (Preview) ثم أعد النشر.`);
  }
  if (!flag) out.warnings.push("ZAHLA_DISABLE_PAID_PROVIDERS=1 غير مضبوط. الحظر فعّال تلقائياً لهذا الفرع، لكن يُنصح بإضافته لبيئة Preview.");
  else out.info.push("ZAHLA_DISABLE_PAID_PROVIDERS=1 مفعّل.");
  if (!out.errors.length) out.info.push("لا مفاتيح مزودين مدفوعين في هذه البيئة.");
  return out;
}

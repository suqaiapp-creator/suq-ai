/*
 * حارس المزودين المدفوعين (OpenAI / Runway) لبيئة الاختبار فقط.
 * يُفعَّل تلقائياً عند نشر الفرع zahla-final-test (VERCEL_GIT_COMMIT_REF)،
 * أو يدوياً بالمتغير ZAHLA_DISABLE_PAID_PROVIDERS=1.
 * في الإنتاج (فرع main) لا يتغيّر شيء: يرجع false.
 */
export const TEST_BRANCH = "zahla-final-test";

export function paidProvidersBlocked(env = process.env) {
  if (String(env.ZAHLA_DISABLE_PAID_PROVIDERS || "") === "1") return true;
  if (String(env.VERCEL_GIT_COMMIT_REF || "") === TEST_BRANCH) return true;
  return false;
}

export const PAID_BLOCK_MESSAGE =
  "المزودون المدفوعون (OpenAI / Runway) معطّلون في بيئة الاختبار. استخدم الاستوديو المجاني.";

/** يرجع Response جاهزاً (403) إن كان الحظر فعّالاً، وإلا null. يُستدعى قبل أي خصم نقاط. */
export function paidProviderBlockResponse(env = process.env) {
  if (!paidProvidersBlocked(env)) return null;
  return new Response(
    JSON.stringify({ success: false, error: PAID_BLOCK_MESSAGE, code: "PAID_PROVIDERS_DISABLED_IN_TEST", points_charged: 0 }),
    { status: 403, headers: { "Content-Type": "application/json" } }
  );
}

export function assertPaidProvidersAllowed(env = process.env) {
  if (paidProvidersBlocked(env)) throw new Error("PAID_PROVIDERS_DISABLED_IN_TEST");
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v) => typeof v === "string" && UUID_RE.test(v);

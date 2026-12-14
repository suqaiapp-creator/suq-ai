/*
 * حارس المزودين المدفوعين (OpenAI / Runway) — الوضع الافتراضي: ممنوع.
 * لا يُسمح بأي استدعاء مدفوع إلا بالمتغير الصريح ZAHLA_ALLOW_PAID_PROVIDERS=1
 * (لا يُضبط إلا بموافقة المالك). الحظر لا يعتمد على اسم الفرع، فيسري على أي فرع/معاينة.
 * ZAHLA_DISABLE_PAID_PROVIDERS=1 يبقى يفرض الحظر حتى لو فُعّل السماح.
 */
export const TEST_BRANCH = "zahla-final-test";

export function paidProvidersBlocked(env = process.env) {
  if (String(env.ZAHLA_DISABLE_PAID_PROVIDERS || "") === "1") return true;
  return String(env.ZAHLA_ALLOW_PAID_PROVIDERS || "") !== "1";
}

export const PAID_BLOCK_MESSAGE =
  "المزودون المدفوعون (OpenAI / Runway) معطّلون ما لم يوافق المالك صراحةً. استخدم الاستوديو المجاني.";

/** يرجع Response جاهزاً (403) إن كان الحظر فعّالاً، وإلا null. يُستدعى قبل أي خصم نقاط. */
export function paidProviderBlockResponse(env = process.env) {
  if (!paidProvidersBlocked(env)) return null;
  return new Response(
    JSON.stringify({ success: false, error: PAID_BLOCK_MESSAGE, code: "PAID_PROVIDERS_DISABLED", points_charged: 0 }),
    { status: 403, headers: { "Content-Type": "application/json" } }
  );
}

export function assertPaidProvidersAllowed(env = process.env) {
  if (paidProvidersBlocked(env)) throw new Error("PAID_PROVIDERS_DISABLED");
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v) => typeof v === "string" && UUID_RE.test(v);

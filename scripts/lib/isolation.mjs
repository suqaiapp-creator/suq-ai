// منطق حارس العزل (نقي وقابل للاختبار). يرجع { errors:[], warnings:[], info:[] }.
// القاعدة: بيئات Preview/Development على Vercel تفشل بناءً (build fails) ما لم تثبت أن كل مفاتيح Supabase فيها تخص مشروع الاختبار فقط.
const b64 = (s) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
export const refFromUrl = (u) => ((String(u || "").match(/^https:\/\/([a-z0-9]{10,40})\.supabase\.co/i) || [])[1] || "").toLowerCase();
/** مفاتيح JWT القديمة تحمل claim اسمه ref = معرّف المشروع. يرجع {ref, role} أو null إن لم يكن JWT. */
export function jwtInfo(k) {
  const p = String(k || "").split(".");
  if (p.length !== 3) return null;
  try { const j = JSON.parse(b64(p[1])); return { ref: String(j.ref || "").toLowerCase(), role: j.role || "" }; } catch { return null; }
}
const KEY_VARS = ["NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_KEY"];
const URL_VARS = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"];

export function checkIsolation(env) {
  const out = { errors: [], warnings: [], info: [] };
  const vercel = (env.VERCEL_ENV || "").trim();               // production | preview | development | ""
  const strict = vercel === "preview" || vercel === "development" || env.ZAHLA_STRICT_ISOLATION === "1";
  const prod = (env.ZAHLA_PROD_SUPABASE_REF || "").trim().toLowerCase();
  const test = (env.ZAHLA_TEST_SUPABASE_REF || "").trim().toLowerCase();
  const label = vercel || (strict ? "strict" : "local");

  if (vercel === "production") {
    if (env.VOICE_LAB === "1") out.errors.push("VOICE_LAB=1 مضبوط في بيئة الإنتاج. مختبر الأصوات ممنوع في الإنتاج.");
    const ref = refFromUrl(env.NEXT_PUBLIC_SUPABASE_URL);
    if (test && ref && ref === test) out.errors.push(`بيئة الإنتاج تشير إلى مشروع الاختبار (${ref}).`);
    if (!prod) out.warnings.push("ZAHLA_PROD_SUPABASE_REF غير مضبوط في الإنتاج (لا يمنع البناء، لكنه مطلوب لتحقق Preview).");
    return out;
  }

  const miss = (n) => out.errors.push(`${n} غير مضبوط. العزل غير قابل للإثبات؛ تم إيقاف البناء (ضبطه إلزامي في Preview/Development).`);
  const soft = (m) => (strict ? out.errors.push(m) : out.warnings.push(m));
  if (!prod) (strict ? miss("ZAHLA_PROD_SUPABASE_REF (معرّف مشروع الإنتاج)") : out.warnings.push("ZAHLA_PROD_SUPABASE_REF غير مضبوط (بناء محلي: تحذير فقط)."));
  if (!test) (strict ? miss("ZAHLA_TEST_SUPABASE_REF (معرّف مشروع الاختبار)") : out.warnings.push("ZAHLA_TEST_SUPABASE_REF غير مضبوط (بناء محلي: تحذير فقط)."));
  if (prod && test && prod === test) out.errors.push("ZAHLA_PROD_SUPABASE_REF يساوي ZAHLA_TEST_SUPABASE_REF: لا عزل.");

  for (const n of URL_VARS) {
    const u = env[n]; if (!u) continue;
    const ref = refFromUrl(u);
    if (!ref) { soft(`${n} ليس رابط Supabase قياسياً؛ لا يمكن التحقق من مشروعه.`); continue; }
    if (prod && ref === prod) out.errors.push(`${n} يشير إلى مشروع الإنتاج (${ref}) في بيئة ${label}.`);
    else if (test && ref !== test) out.errors.push(`${n} يشير إلى مشروع (${ref}) غير مشروع الاختبار المعلن (${test}).`);
    else if (test && ref === test) out.info.push(`${n} → مشروع الاختبار ✓`);
  }
  if (strict && !env.NEXT_PUBLIC_SUPABASE_URL) out.errors.push("NEXT_PUBLIC_SUPABASE_URL غير مضبوط في Preview.");

  for (const n of KEY_VARS) {
    const k = env[n]; if (!k) continue;
    const j = jwtInfo(k);
    if (!j) { if (env.ZAHLA_ALLOW_OPAQUE_KEYS === "1") out.warnings.push(`${n}: مفتاح بصيغة جديدة لا يحمل معرّف المشروع؛ سُمح به صراحةً (ZAHLA_ALLOW_OPAQUE_KEYS=1) — تحقق منه يدوياً.`); else soft(`${n}: لا يمكن إثبات انتماء المفتاح لمشروع الاختبار (ليس JWT يحمل ref). استخدم مفاتيح مشروع الاختبار بصيغة JWT، أو اضبط ZAHLA_ALLOW_OPAQUE_KEYS=1 بعد تحقق يدوي.`); continue; }
    if (!j.ref) { soft(`${n}: JWT بلا ref.`); continue; }
    if (prod && j.ref === prod) out.errors.push(`${n} مفتاح مشروع الإنتاج (${j.ref}) داخل بيئة ${label}. استبدله فوراً بمفتاح مشروع الاختبار.`);
    else if (test && j.ref !== test) out.errors.push(`${n} مفتاح لمشروع (${j.ref}) غير مشروع الاختبار (${test}).`);
    else if (test) out.info.push(`${n} (${j.role}) → مشروع الاختبار ✓`);
  }
  if (strict && !KEY_VARS.some((n) => env[n])) out.errors.push("لا توجد مفاتيح Supabase في Preview.");
  // مفاتيح وسيطة قد تكون مشتركة بين البيئات بالخطأ
  if (env.VOICE_LAB === "1" && vercel !== "preview" && vercel !== "development" && strict) out.warnings.push("VOICE_LAB=1 خارج Preview/Development.");
  return out;
}

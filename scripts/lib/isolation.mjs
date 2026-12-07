// حارس العزل V2. يفشل البناء في Preview/Development (أو ZAHLA_STRICT_ISOLATION=1) ما لم يثبت أن كل ما يخص Supabase يعود لمشروع الاختبار فقط.
// لا يوجد أي متغير أو علامة لتجاوزه. مرجعا المشروعين مثبّتان هنا (ليسا سراً)، ومتغيرات البيئة يجب أن تطابقهما.
// الإثبات الحي (verifyKeysLive) يرسل المفاتيح إلى مشروع الاختبار فقط، ولا يرسل أي مفتاح إلى الإنتاج أبداً.
import { randomBytes } from "node:crypto";

export const PINNED = Object.freeze({ prod: "bfszdcvfrnloyiuqchwi", test: "anjlrtkbnbtlyojeyuxn" });
export const REF_RE = /^[a-z0-9]{10,40}$/;
const b64u = (s) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");

/** تحليل صارم لرابط Supabase: https فقط، المضيف بالضبط <ref>.supabase.co، بلا منفذ/بيانات دخول/مسار/استعلام. */
export function parseSupabaseUrl(raw) {
  const s = String(raw ?? "");
  if (!s || s !== s.trim() || /[\s\\]/.test(s)) return { error: "الرابط فارغ أو فيه فراغات/شرطات عكسية" };
  let u; try { u = new URL(s); } catch { return { error: "رابط غير قابل للتحليل" }; }
  if (u.protocol !== "https:") return { error: "البروتوكول يجب أن يكون https" };
  if (u.username || u.password) return { error: "ممنوع تضمين بيانات دخول في الرابط" };
  if (u.port) return { error: "ممنوع تحديد منفذ" };
  const m = u.hostname.match(/^([a-z0-9]{10,40})\.supabase\.co$/);
  if (!m) return { error: `المضيف (${u.hostname.slice(0, 60)}) ليس <ref>.supabase.co` };
  if ((u.pathname !== "/" && u.pathname !== "") || u.search || u.hash) return { error: "ممنوع مسار/استعلام/هاش في الرابط" };
  return { ref: m[1] };
}
/** استخراج متساهل لمعرّف المشروع (للإنتاج والتقارير فقط). */
export const refFromUrl = (u) => ((String(u || "").match(/^https:\/\/([a-z0-9]{10,40})\.supabase\.co(?:[/:?#]|$)/i) || [])[1] || "").toLowerCase();

/** رابط PostgreSQL: مباشر db.<ref>.supabase.co أو Pooler aws-N-<region>.pooler.supabase.com مع مستخدم <role>.<ref>. المضيف يُفحص دائماً. */
export function parseDbUrl(raw) {
  let u; try { u = new URL(String(raw)); } catch { return { error: "رابط غير قابل للتحليل" }; }
  if (u.protocol !== "postgres:" && u.protocol !== "postgresql:") return { error: "البروتوكول يجب أن يكون postgres/postgresql" };
  for (const k of ["host", "hostaddr", "port", "service", "dbname", "user"]) if (u.searchParams.has(k)) return { error: `ممنوع المعامل ${k} في الاستعلام (قد يغيّر الوجهة)` };
  if (u.port && !["5432", "6543"].includes(u.port)) return { error: `منفذ غير متوقع (${u.port})` };
  const user = (() => { try { return decodeURIComponent(u.username); } catch { return null; } })();
  if (user === null) return { error: "اسم مستخدم غير صالح" };
  const host = u.hostname.toLowerCase();
  let m = host.match(/^db\.([a-z0-9]{10,40})\.supabase\.co$/);
  if (m) {
    const um = user.match(/^[A-Za-z_]+\.([a-z0-9]{10,40})$/);
    if (um && um[1] !== m[1]) return { error: "معرّف المشروع في اسم المستخدم يخالف معرّف المضيف" };
    return { ref: m[1], kind: "direct" };
  }
  if (/^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(host)) {
    const um = user.match(/^[A-Za-z_]+\.([a-z0-9]{10,40})$/);
    return um ? { ref: um[1], kind: "pooler" } : { error: "مستخدم Pooler بلا معرّف مشروع (<role>.<ref>)" };
  }
  return { error: `مضيف قاعدة البيانات (${host.slice(0, 60)}) ليس مضيف Supabase موثوقاً` };
}

/** يصنّف مفتاحاً: {fmt:'sb'|'jwt', type:'publishable'|'secret'|'anon'|'service_role'|..., ref?} أو {error}. لا يثق بأي ادعاء داخل JWT (التوقيع لا يمكن فحصه محلياً؛ الإثبات الحي هو الحكم). */
export const OPAQUE_RE = /^sb_(publishable|secret)_[A-Za-z0-9_-]{16,80}$/;
export function classifyKey(k, now = Date.now()) {
  const s = String(k);
  if (s !== s.trim() || /\s/.test(s)) return { error: "فيه فراغات/أسطر (نسخ ناقص أو زائد)" };
  if (s.startsWith("sb_")) {
    const m = s.match(OPAQUE_RE);
    return m ? { fmt: "sb", type: m[1] } : { error: "شكل مفتاح sb_ غير صالح" };
  }
  const p = s.split(".");
  if (p.length !== 3 || p.some((x) => !/^[A-Za-z0-9_-]+$/.test(x))) return { error: "ليس مفتاح Supabase بصيغة معروفة (sb_… أو JWT)" };
  let h, j; try { h = JSON.parse(b64u(p[0])); j = JSON.parse(b64u(p[1])); } catch { return { error: "JWT غير قابل للقراءة" }; }
  if (h.alg !== "HS256" && h.alg !== "ES256") return { error: `خوارزمية JWT غير مقبولة (${String(h.alg).slice(0, 10)})` };
  if (j.iss !== "supabase") return { error: "JWT بلا iss=supabase" };
  const ref = String(j.ref || "").toLowerCase();
  if (!REF_RE.test(ref)) return { error: "JWT بلا ref صالح" };
  if (typeof j.exp === "number" && j.exp * 1000 < now) return { error: "JWT منتهي الصلاحية" };
  return { fmt: "jwt", type: String(j.role || ""), ref };
}

// المتغيرات التي يقرأها التطبيق فعلياً (تم جردها من الكود): العام: PUBLISHABLE_KEY || PUBLISHABLE_DEFAULT_KEY || ANON_KEY، الخادم: SUPABASE_SERVICE_ROLE_KEY فقط.
export const APP_PUBLIC = ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"];
export const APP_SERVER = ["SUPABASE_SERVICE_ROLE_KEY"];
const EXTRA_PUBLIC = ["SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY"];
const EXTRA_SERVER = ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_KEY"];
const URL_VARS = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"];
const DB_VARS = ["DATABASE_URL", "POSTGRES_URL", "POSTGRES_URL_NON_POOLING", "POSTGRES_PRISMA_URL", "DIRECT_URL", "SUPABASE_DB_URL"];
const PUBLIC_OK = new Set(["publishable", "anon"]), SERVER_OK = new Set(["secret", "service_role"]);
const PRIV_ROLES = new Set(["service_role", "supabase_admin", "postgres", "dashboard_user", "supabase_auth_admin"]);

/** يفحص كل ما يظهر داخل NEXT_PUBLIC_* (أي اسم) بحثاً عن أسرار؛ لا يطبع القيم. */
function scanPublicVars(env, errors) {
  for (const [n, v] of Object.entries(env)) {
    if (!n.startsWith("NEXT_PUBLIC_") || !v) continue;
    const val = String(v);
    if (/(SERVICE_ROLE|SECRET|PASSWORD|PRIVATE|DATABASE|DB_URL|JWT_SECRET)/i.test(n)) errors.push(`${n}: اسم يدل على سرّ داخل متغير عام (يُدمَج في المتصفح). أزله.`);
    if (/sb_secret_/.test(val)) errors.push(`${n}: يحوي مفتاح sb_secret داخل متغير عام. أزله فوراً ودوّر المفتاح.`);
    for (const t of val.match(/eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g) || []) { try { const j = JSON.parse(b64u(t.split(".")[1])); if (PRIV_ROLES.has(j.role)) errors.push(`${n}: يحوي JWT بدور ${j.role} داخل متغير عام. أزله فوراً ودوّر المفتاح.`); } catch { /* ليس JWT */ } }
    if (/postgres(?:ql)?:\/\/[^/@\s]+:[^@\s]+@/i.test(val)) errors.push(`${n}: رابط قاعدة بيانات بكلمة مرور داخل متغير عام.`);
  }
}

export function checkIsolation(env, { pinned = PINNED, now = Date.now() } = {}) {
  const out = { errors: [], warnings: [], info: [], live: [], strict: false, pinned };
  const E = out.errors, vercel = (env.VERCEL_ENV || "").trim();
  const strict = vercel === "preview" || vercel === "development" || env.ZAHLA_STRICT_ISOLATION === "1";
  out.strict = strict;
  const envProd = (env.ZAHLA_PROD_SUPABASE_REF || "").trim().toLowerCase(), envTest = (env.ZAHLA_TEST_SUPABASE_REF || "").trim().toLowerCase();
  const prod = pinned.prod, test = pinned.test, label = vercel || (strict ? "strict" : "local");

  scanPublicVars(env, E);   // كل البيئات، بما فيها الإنتاج

  if (vercel === "production") {
    if (env.VOICE_LAB === "1") E.push("VOICE_LAB=1 مضبوط في بيئة الإنتاج. مختبر الأصوات ممنوع في الإنتاج.");
    for (const n of URL_VARS) { const r = refFromUrl(env[n]); if (r && r === test) E.push(`بيئة الإنتاج: ${n} يشير إلى مشروع الاختبار (${r}).`); }
    for (const n of [...APP_PUBLIC, ...EXTRA_PUBLIC, ...APP_SERVER, ...EXTRA_SERVER]) { const c = env[n] && classifyKey(env[n], now); if (c && c.ref === test) E.push(`بيئة الإنتاج: ${n} مفتاح مشروع الاختبار.`); }
    if (!envProd) out.warnings.push("ZAHLA_PROD_SUPABASE_REF غير مضبوط في الإنتاج (لا يمنع البناء).");
    return out;
  }

  // مرجعا المشروعين: المثبّت هو الحَكَم. متغيرات البيئة (إن وُجدت) يجب أن تطابقه تماماً.
  const enforce = strict || !!(envProd && envTest);
  const bad = (m) => (enforce ? E.push(m) : out.warnings.push(m));
  if (prod === test) E.push("المرجعان المثبّتان متطابقان: لا عزل (خلل في الكود).");
  for (const [n, v, pin] of [["ZAHLA_PROD_SUPABASE_REF", envProd, prod], ["ZAHLA_TEST_SUPABASE_REF", envTest, test]]) {
    if (!v) { bad(`${n} غير مضبوط. ${strict ? "ضبطه إلزامي في Preview/Development." : "(بناء محلي: تحذير فقط)"}`); continue; }
    if (v !== pin) E.push(`${n} (${v.slice(0, 40)}) لا يطابق المعرّف المثبّت في الكود (${pin}). صحّح إعداد البيئة.`);
  }

  for (const n of URL_VARS) {
    const u = env[n]; if (!u) continue;
    const p = parseSupabaseUrl(u);
    if (p.error) { bad(`${n}: ${p.error}.`); continue; }
    if (p.ref === prod) bad(`${n} يشير إلى مشروع الإنتاج (${p.ref}) في بيئة ${label}.`);
    else if (p.ref !== test) bad(`${n} يشير إلى مشروع (${p.ref}) غير مشروع الاختبار (${test}).`);
    else out.info.push(`${n} → مشروع الاختبار ✓`);
  }
  if (strict && !env.NEXT_PUBLIC_SUPABASE_URL) E.push("NEXT_PUBLIC_SUPABASE_URL غير مضبوط (يقرؤه التطبيق).");

  for (const n of DB_VARS) {
    const v = env[n]; if (!v) continue;
    const p = parseDbUrl(v);
    if (p.error) { bad(`${n}: ${p.error}.`); continue; }
    if (p.ref === prod) bad(`${n} يشير إلى قاعدة الإنتاج (${p.ref}).`);
    else if (p.ref !== test) bad(`${n} يشير إلى مشروع (${p.ref}) غير مشروع الاختبار.`);
    else out.info.push(`${n} → قاعدة الاختبار (${p.kind}) ✓`);
  }
  if (env.SUPABASE_DB_PASSWORD) out.warnings.push("SUPABASE_DB_PASSWORD مضبوط: لا يمكن إثبات انتمائه لمشروع الاختبار آلياً؛ تأكد يدوياً.");
  // صيد شامل: أي متغير آخر يذكر مضيف Supabase لمشروع غير الاختبار
  const handled = new Set([...URL_VARS, ...DB_VARS]);
  for (const [n, v] of Object.entries(env)) {
    if (handled.has(n) || !v || /^(ZAHLA_|VERCEL_)/.test(n)) continue;
    for (const m of String(v).matchAll(/(?:\/\/|@|\bdb\.|\bpostgres\.)([a-z0-9]{20})(?:\.supabase\.(?:co|in)\b|[:@])/gi)) {
      const r = m[1].toLowerCase(); if (r === prod) bad(`${n}: يذكر مشروع الإنتاج (${r}).`); else if (r !== test && /supabase|postgres/i.test(String(v))) bad(`${n}: يذكر مشروع Supabase آخر (${r}).`);
    }
  }

  // المفاتيح: النوع الصحيح لكل متغير + المعرّف الثابت + الحضور الإلزامي لما يقرؤه التطبيق
  const check = (names, okSet, cls, pubOrSrv) => {
    for (const n of names) {
      const k = env[n]; if (!k) continue;
      const c = classifyKey(k, now);
      if (c.error) { bad(`${n}: ${c.error}.`); continue; }
      if (!okSet.has(c.type)) { bad(`${n}: نوع المفتاح (${c.type || "؟"}) غير مسموح في متغير ${pubOrSrv}.`); continue; }
      if (c.fmt === "jwt") {
        if (c.ref === prod) { E.push(`${n} مفتاح مشروع الإنتاج (${c.ref}) داخل بيئة ${label}. استبدله فوراً.`); continue; }
        if (c.ref !== test) { bad(`${n} مفتاح لمشروع (${c.ref}) غير مشروع الاختبار.`); continue; }
      }
      out.live.push({ name: n, cls, fmt: c.fmt, type: c.type });
    }
  };
  check([...APP_PUBLIC, ...EXTRA_PUBLIC], PUBLIC_OK, "public", "عام");
  check([...APP_SERVER, ...EXTRA_SERVER], SERVER_OK, "server", "الخادم");
  if (strict) {
    if (!APP_PUBLIC.some((n) => env[n])) E.push(`لا يوجد مفتاح عام بالأسماء التي يقرؤها التطبيق (${APP_PUBLIC.join(" / ")}).`);
    if (!env.SUPABASE_SERVICE_ROLE_KEY) E.push("SUPABASE_SERVICE_ROLE_KEY غير مضبوط (التطبيق يقرؤه وحده للخادم؛ لا يكفي متغير بديل). ضع فيه قيمة sb_secret.");
    for (const n of [...EXTRA_PUBLIC, ...EXTRA_SERVER]) if (env[n]) out.warnings.push(`${n} مضبوط لكن التطبيق لا يقرؤه (يُفحص فقط).`);
  }
  if (env.VOICE_LAB === "1" && !strict) out.warnings.push("VOICE_LAB=1 خارج Preview/Development.");
  return out;
}

const randTok = (n) => { const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"; const b = randomBytes(n); let s = ""; for (let i = 0; i < n; i++) s += A[b[i] % A.length]; return s; };
const b64url = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
function fakeKey(fmt, type, ref) {
  if (fmt === "sb") return `sb_${type}_${randTok(22)}_${randTok(8)}`;
  return `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ iss: "supabase", ref, role: type, iat: 1700000000, exp: 4070908800 })}.${randTok(43)}`;
}
const REST = "/rest/v1/", AUTH = "/auth/v1/settings";
async function status(fetchImpl, ref, path, key, timeoutMs) {
  try { const r = await fetchImpl(`https://${ref}.supabase.co${path}`, { method: "GET", headers: { apikey: key }, redirect: "manual", signal: AbortSignal.timeout(timeoutMs) }); return r.status; }
  catch (e) { return `net:${e?.name || "error"}`; }
}

/**
 * إثبات حي، على مشروع الاختبار فقط (المضيف مثبّت من الكود لا من البيئة)، ولا يُرسل أي مفتاح إلى الإنتاج.
 * معايرة: مفاتيح وهمية من نفس الصيغة والنوع يجب أن تُرفض 401 على نقطتي الفحص. وإلا لا يمكن الاعتماد على الفحص → فشل.
 * مفتاح الخادم (secret/service_role): GET /rest/v1/ (جذر OpenAPI، للمفاتيح الإدارية فقط حسب توثيق Supabase) = 200 بالضبط، وGET /auth/v1/settings = 200 بالضبط أيضاً؛ أي قيمة أخرى في أيٍّ منهما (500/429/302/403/انقطاع) = فشل.
 * المفتاح العام (publishable/anon): GET /auth/v1/settings يجب أن يعطي 200، وGET /rest/v1/ يجب أن يعطي 403 (مفتاح معروف غير إداري؛ وثّقه Supabase للمفاتيح العامة)؛ لا يكفي 403 وحده.
 * أي نتيجة أخرى (شبكة/5xx/429/تحويل/نتيجة غير متوقعة) = فشل (fail closed). لا يُفحص شيء إن وُجدت أخطاء ثابتة.
 * المعايرة كاملة أولاً لكل الأنواع؛ إن فشلت أي معايرة يتوقف الفحص بالكامل قبل إرسال أي مفتاح حقيقي.
 */
export async function verifyKeysLive(env, res, { fetchImpl = globalThis.fetch, timeoutMs = 8000 } = {}) {
  if (res.errors.length) { if (res.live.length) res.info.push("أُوقف الفحص الحي (لم يُرسل أي طلب شبكة) بسبب أخطاء ثابتة أعلاه."); return res; }
  if (!res.live.length) return res;
  if (!res.strict) { res.warnings.push("مفاتيح Supabase لم تُفحص حياً (بناء محلي غير صارم). لفرض الفحص: ZAHLA_STRICT_ISOLATION=1"); return res; }
  if (typeof fetchImpl !== "function") { res.errors.push("تعذّر الفحص الحي: لا يوجد fetch في هذه البيئة."); return res; }
  const ref = res.pinned.test, calib = new Map();
  for (const { fmt, type } of res.live) {
    const id = `${fmt}:${type}`; if (calib.has(id)) continue;
    const f = fakeKey(fmt, type, ref), [a, b] = await Promise.all([status(fetchImpl, ref, REST, f, timeoutMs), status(fetchImpl, ref, AUTH, f, timeoutMs)]);
    calib.set(id, a === 401 && b === 401);
    if (a !== 401 || b !== 401) res.errors.push(`معايرة الفحص فشلت (${id}): مفتاح وهمي أعطى rest=${a} auth=${b} والمتوقع 401/401؛ لا يمكن الاعتماد على نقطة الفحص (أرسل لي الرقمين). لم يُرسل أي مفتاح حقيقي.`);
  }
  if (res.errors.length) return res;   // أي معايرة فاشلة = إيقاف كامل قبل إرسال أي مفتاح حقيقي
  for (const { name, cls, fmt, type } of res.live) {
    if (!calib.get(`${fmt}:${type}`)) continue;
    const k = env[name], [a, b] = await Promise.all([status(fetchImpl, ref, REST, k, timeoutMs), status(fetchImpl, ref, AUTH, k, timeoutMs)]);
    if (a === 401 || b === 401) { res.errors.push(`${name}: مرفوض على مشروع الاختبار (rest=${a} auth=${b}): ليس من هذا المشروع، أو أُلغي/عُطِّل، أو مزوَّر.`); continue; }
    if (cls === "server") {
      if (a !== 200 || b !== 200) { res.errors.push(`${name}: مفتاح خادم لم يعطِ النتيجة المتوقعة على مشروع الاختبار (rest=${a} المتوقع 200، auth=${b} المتوقع 200).`); continue; }
    } else if (!(b === 200 && a === 403)) { res.errors.push(`${name}: مفتاح عام لم يعطِ النتيجة المتوقعة على مشروع الاختبار (auth=${b} المتوقع 200، rest=${a} المتوقع 403). لا يكفي 403 وحده.`); continue; }
    res.info.push(`${name} (${fmt === "sb" ? "sb_" + type : "JWT " + type}) → مثبَت على مشروع الاختبار ✓`);
  }
  return res;
}
export async function runIsolation(env, opts = {}) { const r = checkIsolation(env, opts); return verifyKeysLive(env, r, opts); }

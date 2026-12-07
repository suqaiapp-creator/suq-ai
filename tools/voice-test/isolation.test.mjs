import { randomBytes } from "node:crypto";
import { checkIsolation, runIsolation, PINNED } from "../../scripts/lib/isolation.mjs";
const P = PINNED.prod, T = PINNED.test, OTH = "otherotherother1234";
const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const tok = (n) => randomBytes(n).toString("base64url").slice(0, n);
const jwt = (ref, role = "anon", over = {}) => `${b({ alg: "HS256", typ: "JWT" })}.${b({ iss: "supabase", ref, role, iat: 1700000000, exp: 4070908800, ...over })}.${tok(43)}`;
const PUB = () => `sb_publishable_${tok(22)}_${tok(8)}`, SEC = () => `sb_secret_${tok(22)}_${tok(8)}`;
const url = (r) => `https://${r}.supabase.co`;
const base = { VERCEL_ENV: "preview", ZAHLA_PROD_SUPABASE_REF: P, ZAHLA_TEST_SUPABASE_REF: T, NEXT_PUBLIC_SUPABASE_URL: url(T), NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt(T), SUPABASE_SERVICE_ROLE_KEY: jwt(T, "service_role") };
let bad = 0, n = 0;
const rep = (name, good, extra) => { n++; if (!good) bad++; console.log(good ? "OK  " : "FAIL", name, good ? "" : extra); };
// ---- المرحلة الثابتة (بلا شبكة) ----
const t = (name, env, wantFail, re) => { const r = checkIsolation(env), failed = r.errors.length > 0; rep(name, failed === wantFail && (!re || r.errors.some((e) => re.test(e))), JSON.stringify(r)); };
// الاختبارات الخمسون السابقة (محدّثة للسياسة الجديدة: مرجعان مثبّتان، JWT بـ iss/exp، مفاتيح sb_ تُفحص حياً)
t("preview correct passes (static)", base, false);
t("preview: prod ref var missing fails", { ...base, ZAHLA_PROD_SUPABASE_REF: "" }, true, /ZAHLA_PROD_SUPABASE_REF/);
t("preview: test ref var missing fails", { ...base, ZAHLA_TEST_SUPABASE_REF: "" }, true, /ZAHLA_TEST_SUPABASE_REF/);
t("preview: URL = prod fails", { ...base, NEXT_PUBLIC_SUPABASE_URL: url(P) }, true, /الإنتاج/);
t("preview: anon key of prod fails", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt(P) }, true, /مفتاح مشروع الإنتاج/);
t("preview: service key of prod fails", { ...base, SUPABASE_SERVICE_ROLE_KEY: jwt(P, "service_role") }, true, /SUPABASE_SERVICE_ROLE_KEY/);
t("preview: key of third project fails", { ...base, SUPABASE_SERVICE_ROLE_KEY: jwt(OTH, "service_role") }, true, /غير مشروع الاختبار/);
t("preview: malformed sb_ key fails", { ...base, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_abc" }, true, /شكل مفتاح/);
t("preview: unknown-format key fails", { ...base, SUPABASE_SERVICE_ROLE_KEY: "garbage" }, true, /ليس مفتاح Supabase/);
t("ZAHLA_ALLOW_OPAQUE_KEYS no longer bypasses", { ...base, SUPABASE_SERVICE_ROLE_KEY: "garbage", ZAHLA_ALLOW_OPAQUE_KEYS: "1" }, true);
t("secret key in NEXT_PUBLIC var fails", { ...base, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SEC() }, true, /sb_secret|عام/);
t("service_role JWT in NEXT_PUBLIC var fails", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt(T, "service_role") }, true, /service_role|عام/);
t("publishable in secret var fails", { ...base, SUPABASE_SERVICE_ROLE_KEY: PUB() }, true, /غير مسموح/);
t("preview: DATABASE_URL of prod fails", { ...base, DATABASE_URL: `postgresql://postgres:x@db.${P}.supabase.co:5432/postgres` }, true, /قاعدة الإنتاج/);
t("preview: pooler user of prod fails", { ...base, POSTGRES_URL: `postgresql://postgres.${P}:x@aws-0-eu-central-1.pooler.supabase.com:6543/postgres` }, true, /قاعدة الإنتاج/);
t("preview: DATABASE_URL of test passes", { ...base, DATABASE_URL: `postgresql://postgres:x@db.${T}.supabase.co:5432/postgres` }, false);
t("preview: unparseable DATABASE_URL fails", { ...base, DATABASE_URL: "postgres://foo@bar/db" }, true, /DATABASE_URL/);
t("preview: prod JWT in PUBLISHABLE name fails", { ...base, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: jwt(P) }, true, /الإنتاج/);
t("preview: no URL fails", { ...base, NEXT_PUBLIC_SUPABASE_URL: "" }, true);
t("preview: no keys fails", { VERCEL_ENV: "preview", ZAHLA_PROD_SUPABASE_REF: P, ZAHLA_TEST_SUPABASE_REF: T, NEXT_PUBLIC_SUPABASE_URL: url(T) }, true, /مفتاح/);
t("preview: env test ref = prod fails", { ...base, ZAHLA_TEST_SUPABASE_REF: P }, true);
t("preview: stray SUPABASE_URL to prod fails", { ...base, SUPABASE_URL: url(P) }, true, /SUPABASE_URL/);
t("local build (no VERCEL_ENV) only warns", { NEXT_PUBLIC_SUPABASE_URL: url(P) }, false);
t("local build with ZAHLA_STRICT_ISOLATION fails when unset", { ZAHLA_STRICT_ISOLATION: "1" }, true);
t("production with VOICE_LAB=1 fails", { VERCEL_ENV: "production", VOICE_LAB: "1" }, true, /VOICE_LAB/);
t("production pointing to test project fails", { VERCEL_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: url(T) }, true);
t("production normal passes", { VERCEL_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: url(P) }, false);
// 1) نوع المفتاح لكل متغير (بما فيه JWT)
t("V2-1 anon JWT in server var fails", { ...base, SUPABASE_SERVICE_ROLE_KEY: jwt(T, "anon") }, true, /غير مسموح/);
t("V2-1 service_role JWT in anon var fails", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt(T, "service_role") }, true);
t("V2-1 sb_secret in NEXT_PUBLIC_SUPABASE_ANON_KEY fails", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: SEC() }, true);
t("V2-1 sb_publishable in SERVICE_ROLE var fails", { ...base, SUPABASE_SERVICE_ROLE_KEY: PUB() }, true, /غير مسموح/);
t("V2-1 authenticated-role JWT in public var fails", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt(T, "authenticated") }, true, /غير مسموح/);
t("V2-1 valid types pass (sb_ pair)", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: PUB(), SUPABASE_SERVICE_ROLE_KEY: SEC() }, false);
// 2) مسح كل NEXT_PUBLIC_*
t("V2-2 sb_secret in arbitrary NEXT_PUBLIC_FOO fails", { ...base, NEXT_PUBLIC_FOO: SEC() }, true, /NEXT_PUBLIC_FOO/);
t("V2-2 service_role JWT in NEXT_PUBLIC_BAR fails", { ...base, NEXT_PUBLIC_BAR: `x=${jwt(T, "service_role")}` }, true, /NEXT_PUBLIC_BAR/);
t("V2-2 secret-looking name fails", { ...base, NEXT_PUBLIC_SERVICE_ROLE_THING: "abc" }, true, /اسم يدل/);
t("V2-2 postgres URL with password in NEXT_PUBLIC fails", { ...base, NEXT_PUBLIC_X: "postgres://u:pw@h/db" }, true, /كلمة مرور/);
t("V2-2 scan also applies in production", { VERCEL_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: url(P), NEXT_PUBLIC_Y: SEC() }, true, /NEXT_PUBLIC_Y/);
t("V2-2 anon JWT in NEXT_PUBLIC_Z is not flagged", { ...base, NEXT_PUBLIC_Z: jwt(T, "anon") }, false);
// 3) أسماء المتغيرات التي يقرؤها التطبيق
t("V2-3 only SUPABASE_SECRET_KEY (unused name) fails", { ...base, SUPABASE_SERVICE_ROLE_KEY: "", SUPABASE_SECRET_KEY: SEC() }, true, /SUPABASE_SERVICE_ROLE_KEY غير مضبوط/);
t("V2-3 only SUPABASE_ANON_KEY (unused name) fails", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: "", SUPABASE_ANON_KEY: jwt(T) }, true, /بالأسماء التي يقرؤها/);
t("V2-3 PUBLISHABLE_DEFAULT_KEY alone is accepted", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: "", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY: PUB() }, false);
t("V2-3 prod key in an unused alias var still fails", { ...base, SUPABASE_SERVICE_KEY: jwt(P, "service_role") }, true, /الإنتاج/);
// 4) تحليل الرابط
for (const [name, u] of [["http", `http://${T}.supabase.co`], ["port", `https://${T}.supabase.co:8443`], ["userinfo", `https://user:pw@${T}.supabase.co`], ["path", `https://${T}.supabase.co/rest/v1`], ["query", `https://${T}.supabase.co/?a=1`], ["trailing dot", `https://${T}.supabase.co.`], ["suffix attack", `https://${T}.supabase.co.evil.com`], ["at-sign attack", `https://${T}.supabase.co@evil.com`], ["path attack", `https://evil.com/${T}.supabase.co`], ["other TLD", `https://${T}.supabase.com`], ["backslash", `https://evil.com\\@${T}.supabase.co`], ["leading space", ` https://${T}.supabase.co`]])
  t(`V2-4 URL ${name} fails`, { ...base, NEXT_PUBLIC_SUPABASE_URL: u }, true);
t("V2-4 URL uppercase host passes", { ...base, NEXT_PUBLIC_SUPABASE_URL: `HTTPS://${T.toUpperCase()}.SUPABASE.CO` }, false);
t("V2-4 URL with trailing slash passes", { ...base, NEXT_PUBLIC_SUPABASE_URL: `${url(T)}/` }, false);
t("V2-4 stray SUPABASE_URL with port fails", { ...base, SUPABASE_URL: `https://${T}.supabase.co:444` }, true);
// 5) روابط PostgreSQL والـ Pooler
const pg = (h, user = "postgres", extra = "", port = 5432) => `postgresql://${user}:pw@${h}:${port}/postgres${extra}`;
t("V2-5 pooler host evil + test user fails", { ...base, DATABASE_URL: pg("aws-0-eu.evil.com", `postgres.${T}`) }, true, /موثوق/);
t("V2-5 pooler host lookalike fails", { ...base, DATABASE_URL: pg("aws-0-eu.pooler.supabase.com.evil.com", `postgres.${T}`) }, true);
t("V2-5 direct host evil fails", { ...base, DATABASE_URL: pg("db.evil.com") }, true);
t("V2-5 localhost fails in preview", { ...base, DATABASE_URL: pg("localhost") }, true);
t("V2-5 pooler good host + prod user fails", { ...base, DATABASE_URL: pg("aws-0-eu-central-1.pooler.supabase.com", `postgres.${P}`, "", 6543) }, true, /قاعدة الإنتاج/);
t("V2-5 pooler good host + test user passes", { ...base, DATABASE_URL: pg("aws-0-eu-central-1.pooler.supabase.com", `postgres.${T}`, "", 6543) }, false);
t("V2-5 pooler user without ref fails", { ...base, DATABASE_URL: pg("aws-0-eu-central-1.pooler.supabase.com", "postgres") }, true, /بلا معرّف/);
t("V2-5 direct host test, user ref prod fails", { ...base, DATABASE_URL: pg(`db.${T}.supabase.co`, `postgres.${P}`) }, true, /يخالف/);
t("V2-5 ?host= override fails", { ...base, DATABASE_URL: pg(`db.${T}.supabase.co`, "postgres", `?host=db.${P}.supabase.co`) }, true, /host/);
t("V2-5 ?hostaddr= override fails", { ...base, DATABASE_URL: pg(`db.${T}.supabase.co`, "postgres", "?hostaddr=1.2.3.4") }, true);
t("V2-5 odd port fails", { ...base, DATABASE_URL: pg(`db.${T}.supabase.co`, "postgres", "", 9999) }, true, /منفذ/);
t("V2-5 non-postgres protocol fails", { ...base, DATABASE_URL: `mysql://u:p@db.${T}.supabase.co/x` }, true);
t("V2-5 prod ref hidden in other var is caught", { ...base, SOME_OTHER_URL: `https://${P}.supabase.co/storage/v1` }, true, /SOME_OTHER_URL/);
// 8) JWT: ادعاءات بلا ثقة (التوقيع يُحسم حياً)
t("V2-8 JWT without iss fails", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt(T, "anon", { iss: "evil" }) }, true, /iss/);
t("V2-8 expired JWT fails", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt(T, "anon", { exp: 1600000000 }) }, true, /منتهي/);
t("V2-8 JWT without ref fails", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("", "anon") }, true, /ref/);
t("V2-8 alg=none JWT fails", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: `${b({ alg: "none" })}.${b({ iss: "supabase", ref: T, role: "anon" })}.x` }, true, /خوارزمية/);
// 9) المرجعان المثبّتان
t("V2-9 env prod ref differs from pinned fails", { ...base, ZAHLA_PROD_SUPABASE_REF: OTH }, true, /لا يطابق المعرّف المثبّت/);
t("V2-9 env test ref differs from pinned fails", { ...base, ZAHLA_TEST_SUPABASE_REF: OTH }, true, /لا يطابق المعرّف المثبّت/);
t("V2-9 env refs swapped fails", { ...base, ZAHLA_PROD_SUPABASE_REF: T, ZAHLA_TEST_SUPABASE_REF: P }, true);
// 14) الإنتاج لا يتأثر
t("V2-14 production with its own prod keys and refs passes", { VERCEL_ENV: "production", ZAHLA_PROD_SUPABASE_REF: P, NEXT_PUBLIC_SUPABASE_URL: url(P), NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt(P), SUPABASE_SERVICE_ROLE_KEY: jwt(P, "service_role") }, false);
t("V2-14 production with test-project JWT fails", { VERCEL_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: url(P), SUPABASE_SERVICE_ROLE_KEY: jwt(T, "service_role") }, true);

// ===== الفحص الحي بخادم وهمي: يحاكي مشروع الاختبار فقط ويسجّل كل طلب =====
// ملاحظة: بنفس منطق Supabase الموثق: المفتاح الإداري → rest 200؛ العام → rest 403 و auth 200؛ غير المعروف → 401/401
const mk = (keys, calls = [], over = {}) => async (u, init) => {
  const U = new URL(u); calls.push({ host: U.hostname, path: U.pathname, headers: Object.keys(init.headers), key: init.headers.apikey, proto: U.protocol });
  if (over.throw) throw Object.assign(new Error("x"), { name: "TypeError" });
  if (over.all) return { status: over.all };
  if (U.hostname !== `${T}.supabase.co`) return { status: 500 };
  const k = keys.get(init.headers.apikey); if (!k) return { status: 401 };
  return { status: U.pathname === "/rest/v1/" ? k.rest : U.pathname === "/auth/v1/health" ? (k.health ?? 200) : k.auth };
};
// القيم الفعلية المرصودة في سجل Vercel: المفتاح العام: rest=401 auth=200؛ السري: rest=200 auth=200؛ الوهمي: 401
const ADM = { rest: 200, auth: 200, health: 200 }, PBL = { rest: 401, auth: 200, health: 200 };
const tp = PUB(), ts = SEC(), anon = jwt(T, "anon"), svc = jwt(T, "service_role");
const world = () => new Map([[tp, PBL], [ts, ADM], [anon, PBL], [svc, ADM]]);
const sb = { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: "", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: tp, SUPABASE_SERVICE_ROLE_KEY: ts };
const a = async (name, env, f, wantFail, re) => { const r = await runIsolation(env, { fetchImpl: f, timeoutMs: 500 }), failed = r.errors.length > 0; rep(name, failed === wantFail && (!re || r.errors.some((e) => re.test(e))), JSON.stringify(r)); return r; };
const calls = [];
const r0 = await a("LIVE sb_ keys of test pass", sb, mk(world(), calls), false);
rep("LIVE keys never printed", ![tp, ts].some((k) => JSON.stringify(r0).includes(k)));
rep("LIVE only https to the pinned test host, apikey header only, no Authorization", calls.length > 0 && calls.every((c) => c.proto === "https:" && c.host === `${T}.supabase.co` && c.headers.length === 1 && c.headers[0] === "apikey"));
await a("LIVE legacy JWT anon+service_role of test pass", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: svc }, mk(world()), false);
await a("LIVE app var names: sb_ in ANON + SERVICE_ROLE pass", { ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: tp, SUPABASE_SERVICE_ROLE_KEY: ts }, mk(world()), false);
await a("LIVE mixed legacy anon + sb_secret pass", { ...sb, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: anon }, mk(world()), false);
// المفتاح غير معروف لمشروع الاختبار (مفتاح إنتاج أو عشوائي أو مُلغى أو JWT مزوّر)
const prodPub = PUB(), prodSec = SEC();
await a("LIVE prod-project sb_publishable (unknown to test) fails", { ...sb, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: prodPub }, mk(world()), true, /مرفوض/);
await a("LIVE prod-project sb_secret (unknown to test) fails", { ...sb, SUPABASE_SERVICE_ROLE_KEY: prodSec }, mk(world()), true, /SUPABASE_SERVICE_ROLE_KEY: مرفوض/);
await a("LIVE random sb_ keys fail", { ...sb, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUB(), SUPABASE_SERVICE_ROLE_KEY: SEC() }, mk(world()), true);
await a("LIVE forged JWT (right ref, wrong signature) fails", { ...base, SUPABASE_SERVICE_ROLE_KEY: jwt(T, "service_role") }, mk(world()), true, /مرفوض|مزوَّر/);
await a("LIVE revoked secret fails", sb, mk(new Map([[tp, PBL]])), true, /مرفوض/);
// 7) 403 وحده ليس دليلاً
// V2.1: مفتاح الخادم لا ينجح إلا إذا كان Auth=200 أيضاً (حتى لو REST=200)
for (const [nm, st] of [["500", 500], ["429", 429], ["302", 302], ["403", 403], ["401", 401]]) await a(`V2.1 server key REST=200 but Auth=${nm} fails`, sb, mk(new Map([[tp, PBL], [ts, { rest: 200, auth: st }]])), true, /SUPABASE_SERVICE_ROLE_KEY/);
{ // انقطاع الشبكة على Auth فقط لمفتاح الخادم
  const f = async (u, init) => { const U = new URL(u); if (init.headers.apikey === ts && U.pathname === "/auth/v1/settings") throw Object.assign(new Error("x"), { name: "TypeError" }); return mk(world())(u, init); };
  await a("V2.1 server key REST=200 but Auth network error fails", sb, f, true, /SUPABASE_SERVICE_ROLE_KEY/);
  const f2 = async (u, init) => { const U = new URL(u); if (init.headers.apikey === ts && U.pathname === "/rest/v1/") throw Object.assign(new Error("x"), { name: "TypeError" }); return mk(world())(u, init); };
  await a("V2.1 server key Auth=200 but REST network error fails", sb, f2, true, /SUPABASE_SERVICE_ROLE_KEY/);
}
// V2.1: أي معايرة فاشلة توقف الفحص كله قبل إرسال أي مفتاح حقيقي
{ const real = new Set([tp, ts, anon, svc]);
  for (const [nm, bad_] of [["secret calibration", (k) => k.startsWith("sb_secret_")], ["publishable calibration", (k) => k.startsWith("sb_publishable_")]]) {
    const c = []; const inner = mk(world(), c);
    const f = async (u, init) => { const r = await inner(u, init); return (!real.has(init.headers.apikey) && bad_(init.headers.apikey)) ? { status: 200 } : r; };
    await a(`V2.1 ${nm} fails → whole probe stops`, sb, f, true, /معايرة/);
    rep(`V2.1 ${nm} fails → no real key was sent`, c.length > 0 && c.every((x) => !real.has(x.key)), JSON.stringify(c.map((x) => x.path)));
  }
  const c = []; await a("V2.1 mixed types: one calibration fails → no real key sent at all", { ...sb, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: anon }, async (u, init) => { const r = await mk(world(), c)(u, init); return !real.has(init.headers.apikey) && init.headers.apikey.split(".").length === 3 ? { status: 200 } : r; }, true, /معايرة/);
  rep("V2.1 mixed types: zero real keys sent", c.every((x) => !real.has(x.key)));
}
await a("LIVE server key answering 403 on rest fails", sb, mk(new Map([[tp, PBL], [ts, { rest: 403, auth: 200 }]])), true, /لم يعطِ النتيجة المتوقعة/);
// V2.2: المفتاح العام — يحاكي نتيجة Supabase الحقيقية (rest=401 auth=200) ويجب أن ينجح
await a("V2.2 real Supabase shape: publishable rest=401 auth=200 health=200 passes", sb, mk(new Map([[tp, { rest: 401, auth: 200, health: 200 }], [ts, ADM]])), false);
await a("V2.2 real Supabase shape: legacy anon rest=401 auth=200 passes", { ...sb, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: anon }, mk(new Map([[anon, { rest: 401, auth: 200, health: 200 }], [ts, ADM]])), false);
await a("V2.2 publishable: rest=401 alone is NOT proof (auth/health 401) fails", sb, mk(new Map([[tp, { rest: 401, auth: 401, health: 401 }], [ts, ADM]])), true, /مرفوض/);
for (const [nm, v] of [["500", 500], ["429", 429], ["302", 302], ["403", 403], ["401", 401], ["204", 204]]) {
  await a(`V2.2 publishable auth=200 but health=${nm} fails`, sb, mk(new Map([[tp, { rest: 401, auth: 200, health: v }], [ts, ADM]])), true, /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  await a(`V2.2 publishable health=200 but auth=${nm} fails`, sb, mk(new Map([[tp, { rest: 401, auth: v, health: 200 }], [ts, ADM]])), true, /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
}
{ const f = async (u, init) => { const U = new URL(u); if (init.headers.apikey === tp && U.pathname === "/auth/v1/health") throw Object.assign(new Error("x"), { name: "TypeError" }); return mk(world())(u, init); };
  await a("V2.2 publishable health network error fails", sb, f, true, /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/); }
await a("V2.2 server key still verified by rest+auth (unchanged)", sb, mk(new Map([[tp, PBL], [ts, { rest: 200, auth: 200, health: 401 }]])), false);
await a("V2.2 publishable key presented where server key expected fails (rest=401)", { ...sb, SUPABASE_SERVICE_ROLE_KEY: tp }, mk(world()), true);
{ // نقطة health لا تميّز (تقبل المفاتيح الوهمية) → فشل المعايرة قبل إرسال أي مفتاح حقيقي
  const real = new Set([tp, ts]), c = []; const inner = mk(world(), c);
  const f = async (u, init) => (new URL(u).pathname === "/auth/v1/health" && !real.has(init.headers.apikey)) ? (c.push({ key: init.headers.apikey }), { status: 200 }) : inner(u, init);
  await a("V2.2 health accepting fake keys fails calibration", sb, f, true, /معايرة/);
  rep("V2.2 health calibration failure → no real key sent", c.every((x) => !real.has(x.key))); }
await a("V2.2 prod/random publishable (401 everywhere) fails", { ...sb, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: prodPub }, mk(world()), true, /مرفوض/);
await a("LIVE secret key placed in public var fails (static first)", { ...sb, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ts }, mk(world()), true);
await a("LIVE endpoint accepting every key fails calibration", sb, mk(world(), [], { all: 200 }), true, /معايرة/);
await a("LIVE endpoint returning 403 for fake keys fails calibration", sb, mk(world(), [], { all: 403 }), true, /معايرة/);
await a("LIVE endpoint rejecting everything fails", sb, mk(world(), [], { all: 401 }), true, /مرفوض/);
await a("LIVE network down fails closed", sb, mk(world(), [], { throw: true }), true);
await a("LIVE 5xx fails closed", sb, mk(world(), [], { all: 503 }), true);
await a("LIVE 429 fails closed", sb, mk(world(), [], { all: 429 }), true);
await a("LIVE redirect fails closed", sb, mk(world(), [], { all: 302 }), true);
await a("LIVE no fetch fails closed", sb, null, true, /fetch/);
// 6) لا شبكة عند وجود أخطاء ثابتة
for (const [name, env] of [["prod ref mismatch", { ...sb, ZAHLA_PROD_SUPABASE_REF: T }], ["prod URL", { ...sb, NEXT_PUBLIC_SUPABASE_URL: url(P) }], ["prod JWT key", { ...base, SUPABASE_SERVICE_ROLE_KEY: jwt(P, "service_role") }], ["secret in public var", { ...sb, NEXT_PUBLIC_FOO: SEC() }], ["bad DB host", { ...sb, DATABASE_URL: pg("evil.com") }], ["missing SERVICE_ROLE", { ...sb, SUPABASE_SERVICE_ROLE_KEY: "" }]]) {
  const c = []; await a(`V2-6 static error (${name}) → zero network calls`, env, mk(world(), c), true); rep(`V2-6 (${name}) calls=0`, c.length === 0, JSON.stringify(c.length));
}
// 10) لا مفاتيح إلى الإنتاج أبداً
const c10 = []; await a("V2-10 mixed run", sb, mk(world(), c10), false); await a("V2-10 unknown key run", { ...sb, SUPABASE_SERVICE_ROLE_KEY: prodSec }, mk(world(), c10), true);
rep("V2-10 no request ever targets prod or another host; prod-like key only sent to test host", c10.every((c) => c.host === `${T}.supabase.co`));
rep("V2-10 PINNED refs are the agreed values", P === "bfszdcvfrnloyiuqchwi" && T === "anjlrtkbnbtlyojeyuxn");
await a("local build: keys not probed, only warns", { NEXT_PUBLIC_SUPABASE_URL: url(T), SUPABASE_SERVICE_ROLE_KEY: ts }, mk(new Map(), []), false);
let called = 0; await a("production env: no probes", { VERCEL_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: url(P), SUPABASE_SERVICE_ROLE_KEY: prodSec }, async () => { called++; return { status: 200 }; }, false); rep("production made no network calls", called === 0);
console.log(`\nTOTAL ${n}, FAILED ${bad}`);
process.exit(bad ? 1 : 0);

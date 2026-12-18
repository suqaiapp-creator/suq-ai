/* أدوات شبكة صغيرة لحفظ المنتجات (بدون اعتماد على React): اكتشاف الاتصال، مهلة، تصنيف الخطأ، ثبات request_id.
   مهم: انتهاء المهلة أو انقطاع الشبكة لا يعني أن الخادم لم ينفّذ الطلب؛ لذلك تُعاد المحاولة بنفس request_id
   (الخادم يمنع التكرار)، وتُصفَّر الهوية فقط بعد نجاح مؤكد أو عند تغيّر بيانات الطلب نفسه. */

export const NET_MSG = {
  ar: {
    offline: "لا يوجد اتصال بالإنترنت. بياناتك ما زالت في الصفحة، اتصل ثم اضغط حفظ.",
    network: "تعذر الاتصال بالخادم. تأكد من الإنترنت ثم اضغط حفظ مرة أخرى؛ بياناتك محفوظة في الصفحة ولن يتكرر المنتج.",
    timeout: "انتهت مهلة الاتصال. قد يكون الحفظ تم؛ اضغط حفظ مرة أخرى وسيُتحقق منه دون تكرار.",
    upload: "تعذر رفع الصورة. تأكد من الإنترنت ثم اضغط حفظ مرة أخرى.",
    uploadTimeout: "انتهت مهلة رفع الصورة. اضغط حفظ مرة أخرى.",
    server: "تعذر حفظ المنتج. حاول مرة أخرى.",
    choosePrev: "لديك محاولة حفظ سابقة غير محسومة. اختر «متابعة المحاولة السابقة» أو «بدء منتج جديد» أولاً.",
    server_unknown: "حدث خطأ في الخادم وقد يكون الحفظ تم. اضغط حفظ مرة أخرى وسيُتحقق منه دون تكرار.",
    updateFail: "تم حفظ المنتج لكن تعديل بياناته الأخيرة لم يكتمل. اضغط حفظ لإعادة المحاولة.",
    imageKept: "تم حفظ المنتج بالصورة الأولى. تغيير الصورة بعد الحفظ غير متاح حالياً.",
  },
  en: {
    offline: "No internet connection. Your data is still on this page; reconnect and tap Save.",
    network: "Could not reach the server. Check your internet and tap Save again; your data is kept and the product will not be duplicated.",
    timeout: "The connection timed out. The save may have gone through; tap Save again and it will be checked without duplicating.",
    upload: "Could not upload the photo. Check your internet and tap Save again.",
    uploadTimeout: "Photo upload timed out. Tap Save again.",
    server: "Could not save the product. Please try again.",
    choosePrev: "You have an unresolved previous save attempt. Choose “Continue previous attempt” or “Start a new product” first.",
    server_unknown: "A server error occurred and the save may have gone through. Tap Save again and it will be checked without duplicating.",
    updateFail: "The product was saved but your latest changes were not applied. Tap Save to retry.",
    imageKept: "The product was saved with the first photo. Changing the photo after saving is not available yet.",
  },
};

export const isOnline = () => (typeof navigator === "undefined" ? true : navigator.onLine !== false);

/* بصمة بيانات الطلب: إن تغيّرت البيانات بين محاولتين يُنشأ request_id جديد، وإلا يُعاد نفسه */
export const fingerprint = (obj) => JSON.stringify(obj);
export function takeRequestId(ref, fp, gen = () => crypto.randomUUID()) {
  if (!ref.current || ref.current.fp !== fp) ref.current = { fp, id: gen() };
  return ref.current.id;
}
export const clearRequestId = (ref) => { ref.current = null; };

export function withTimeout(promise, ms) {
  let t;
  const timer = new Promise((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error("timeout"), { name: "TimeoutError" })), ms); });
  return Promise.race([promise, timer]).finally(() => clearTimeout(t));
}

/* kind: ok | offline | timeout | network | http. لا يرمي أبداً. */
export async function postJson(url, body, { timeoutMs = 20000, fetchImpl, online = isOnline } = {}) {
  if (!online()) return { kind: "offline" };
  const f = fetchImpl || ((...a) => fetch(...a));
  const ac = typeof AbortController !== "undefined" ? new AbortController() : null;
  let res;
  try {
    res = await withTimeout(f(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ac?.signal }), timeoutMs);
  } catch (e) {
    ac?.abort();
    return { kind: e?.name === "TimeoutError" ? "timeout" : "network" };
  }
  const out = await res.json().catch(() => null);
  if (!res.ok || !out?.ok) return { kind: "http", status: res.status, out };
  return { kind: "ok", status: res.status, out };
}

export function messageFor(kind, lang) {
  const m = NET_MSG[lang === "en" ? "en" : "ar"];
  return m[kind] || m.server;
}

/* خطأ رفع الملف (supabase storage أو مهلة): offline/timeout/upload */
export function uploadErrorKind(e, online = isOnline) {
  if (!online()) return "offline";
  return e?.name === "TimeoutError" ? "uploadTimeout" : "upload";
}

/* ===== رفع الصورة بدون رفع مكرر =====
   state (ref.current) = { file, id, up, path, promise, url }.
   - مسار الرفع ثابت لكل ملف مختار (id يُولَّد مرة واحدة) فلا ينتج ملف جديد عند كل محاولة.
   - انتهاء المهلة لا يلغي الرفع الفعلي: الوعد يبقى قيد التنفيذ، وإعادة المحاولة تنتظره نفسه ولا تبدأ رفعاً ثانياً بالتزامن.
   - إن اكتمل الرفع المتأخر يُسجَّل الرابط تلقائياً. فشل الرفع يمسح الوعد فقط (لا حذف من Storage).
   - upsert=false في المستدعي: "already exists" (409) يُعدّ نجاحاً لأن الملف نفسه رُفع سابقاً. */
export const isAlreadyExists = (e) => !!e && (String(e.statusCode) === "409" || /already exists|duplicate/i.test(String(e.message || "")));

export async function ensureUploaded(ref, file, { userId, prepare, upload, publicUrl, timeoutMs = 60000, gen = () => crypto.randomUUID() }) {
  if (!ref.current || ref.current.file !== file) ref.current = { file, id: gen() };
  const st = ref.current;
  if (st.url) return st.url;
  if (!st.promise) {
    if (!st.up) st.up = await prepare(file);                 // { body, ext, type }
    if (ref.current !== st) throw Object.assign(new Error("stale"), { name: "StaleError" });
    st.path = st.path || `${userId}/${st.id}.${st.up.ext}`;
    const p = Promise.resolve(upload(st.path, st.up)).then(({ error }) => {
      if (error && !isAlreadyExists(error)) throw error;
      st.url = publicUrl(st.path);
      return st.url;
    });
    st.promise = p;
    p.catch(() => { if (st.promise === p) st.promise = null; });   // فشل حقيقي: تُسمح إعادة الرفع لنفس المسار
  }
  return withTimeout(st.promise, timeoutMs);
}

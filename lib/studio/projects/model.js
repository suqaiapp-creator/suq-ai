/*
 * مشاريع استوديو الوصفات داخل حساب التاجر (IM-3): بدون أي تعديل على مخطط قاعدة البيانات.
 * صف في ad_videos (mode="studio_recipes") + بيانات المشروع JSON في العمود النصي prompt.
 * ثلاثة ملفات في حاوية خاصة: الفيديو + الصورة المصغرة + لقطة صورة المنتج المقصوصة (مُعنونة بالبصمة، مشتركة بين المشاريع).
 */
export const KIND = "studio_recipes";
/* حاوية خاصة (Private) جديدة بروابط موقّعة مؤقتة؛ الحاوية العامة ad-videos لا تُمسّ فتبقى الفيديوهات السابقة تعمل. تُنشأ بعد موافقة صريحة. */
export const BUCKET = process.env.ZAHLA_PROJECTS_BUCKET || "studio-projects";
export const LIMITS = Object.freeze({
  maxProjects: 30,            // مشروع لكل تاجر
  maxTotalBytes: 600 * 1048576, // 600 MB لكل تاجر
  maxVideoBytes: 40 * 1048576,  // 30 ث @1080p ≈ 15–20 MB؛ هامش أمان
  maxThumbBytes: 400 * 1024,
  maxSrcBytes: 1.5 * 1048576,   // لقطة صورة المنتج المقصوصة (PNG شفاف ≤1600px)
  signedTtl: 3600,              // ثانية: صلاحية روابط العرض/التنزيل
  maxPendingBytes: 150 * 1048576, // سقف الملفات المرفوعة وغير المثبّتة لكل محل (يمنع تراكم يتامى عبر init متكرر)
  trashAgeMs: 7 * 86400_000,    // لقطة لم يعد يستخدمها مشروع: تبقى 7 أيام في سلة قبل الحذف النهائي (تُستعاد تلقائياً إن احتيجت)
  trashAgeMs: 7 * 86400_000,    // لقطة لم يعد يستخدمها مشروع: تبقى 7 أيام في سلة قبل الحذف النهائي (تُستعاد تلقائياً إن احتيجت)
  orphanAgeMs: 3600_000,        // لا يُكنَس ملف غير مرتبط قبل مرور ساعة (رفع جارٍ)
  maxPromptChars: 6000,
});
/* حد الفيديو حسب المدة: ≤15ث → 40MB. 30ث @1080p بمعدل 12Mbps ≈ 46MB فيُرفع الحد إلى 60MB عند تفعيل 30ث. */
/* حد Storage الفعلي للـ bucket الحالي (40MB). دالة SQL تقبل حتى 60MB، لكن الرفع أكبر من حد الـ bucket يفشل؛ نرفض مبكراً برمز واضح بدل فشل الرفع.
   عند رفع حد الـ bucket لاحقاً يُضبط ZAHLA_PROJECTS_BUCKET_BYTES=62914560 فيتفعّل حد 60MB لمدد >15ث دون تعديل كود. */
const BUCKET_BYTES = Number(process.env.ZAHLA_PROJECTS_BUCKET_BYTES) || 40 * 1048576;
export const videoLimit = (seconds) => Math.min(BUCKET_BYTES, Number(seconds) > 15 ? 60 * 1048576 : LIMITS.maxVideoBytes);
const FORMATS = ["1:1", "4:5", "9:16", "16:9"], DURS = [5, 10, 15, 30], UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, SHA = /^[0-9a-f]{64}$/;
export const isUuid = (s) => UUID.test(String(s || ""));
const str = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const num = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };

/** ينظّف/يتحقق من إعدادات المشروع القادمة من العميل؛ يرجع null إن كانت غير صالحة */
export function sanitizeProject(p) {
  if (!p || typeof p !== "object") return null;
  const format = FORMATS.includes(p.format) ? p.format : null, dur = DURS.includes(Number(p.dur)) ? Number(p.dur) : null;
  if (!format || !dur) return null;
  return {
    v: 1, kind: KIND,
    product: { id: isUuid(p.product?.id) ? p.product.id : null, image_url: /^https:\/\//.test(String(p.product?.image_url || "")) ? str(p.product.image_url, 500) : null },
    title: str(p.title, 70), sub: str(p.sub, 90), desc: str(p.desc, 400), lang: p.lang === "en" ? "en" : "ar",
    format, dur, optIdx: Math.round(num(p.optIdx, 0, 2, 0)), forceCat: p.forceCat ? str(p.forceCat, 40) : null,
    styles: Array.isArray(p.styles) ? (p.styles.map((x) => String(x)).filter((x) => /^[a-z0-9]{2,20}$/.test(x)).slice(0, 3).length === 3 ? p.styles.map((x) => String(x)).filter((x) => /^[a-z0-9]{2,20}$/.test(x)).slice(0, 3) : null) : null,
    seen: (Array.isArray(p.seen) ? p.seen : []).map((x) => String(x)).filter((x) => /^[a-z0-9]{2,20}$/.test(x)).slice(-24),
    brandShow: p.brandShow && typeof p.brandShow === "object" ? Object.fromEntries(["logo", "name", "price", "order", "phone", "whatsapp", "social", "website"].map((k) => [k, !!p.brandShow[k]])) : null,
    features: (Array.isArray(p.features) ? p.features : []).map((x) => str(x, 24)).filter(Boolean).slice(0, 3),
    price: str(p.price, 9).replace(/[^\d.]/g, ""), oldPrice: str(p.oldPrice, 9).replace(/[^\d.]/g, ""),
    music: !!p.music, silent: !!p.silent, W: Math.round(num(p.W, 100, 4096, 0)), H: Math.round(num(p.H, 100, 4096, 0)), seconds: num(p.seconds, 1, 60, dur),
  };
}
export const packPrompt = (project, meta) => JSON.stringify({ ...project, ...meta });
export function parsePrompt(prompt) {
  try { const o = JSON.parse(prompt); return o && o.kind === KIND && o.v === 1 ? o : null; } catch { return null; }
}
export const projectPaths = (shopId, id) => ({ video: `studio/${shopId}/${id}.mp4`, thumb: `studio/${shopId}/${id}.jpg` });
/** لقطة المنتج مُعنونة بالبصمة: نفس الصورة = ملف واحد تشاركه كل مشاريع التاجر (لا تكرار) */
export const srcPath = (shopId, sha) => `studio/${shopId}/src/${sha}.png`;
/** فحص المحتوى الفعلي (Magic bytes) لا الامتداد */
export function sniff(kind, b) {
  if (!b || b.length < 12) return false;
  if (kind === "video") return b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70; // "ftyp"
  if (kind === "thumb") return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (kind === "src") return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x);
  return false;
}
/** مسارات الملفات المتوقعة فقط (لا نثق بالمسارات المخزنة في prompt لأن RLS كان يسمح للتاجر بتعديلها مباشرة قبل تقييدها) */
export const okPath = (shopId, kind, p) => typeof p === "string" && (kind === "src" ? new RegExp(`^studio/${shopId}/src/[0-9a-f]{64}\\.png$`, "i") : new RegExp(`^studio/${shopId}/[0-9a-f-]{36}\\.${kind === "video" ? "mp4" : "jpg"}$`, "i")).test(p);
export const ownsPath = (shopId, path) => typeof path === "string" && path.startsWith(`studio/${shopId}/`) && !path.includes("..");

/** حصة التاجر: لقطة المنتج تُحسب مرة واحدة لكل بصمة مهما تكرر استخدامها */
export function usage(rows) {
  const ps = rows.map((r) => parsePrompt(r.prompt)).filter(Boolean), seen = new Set();
  let bytes = 0; for (const p of ps) { bytes += (p.bytes?.video || 0) + (p.bytes?.thumb || 0); if (p.src?.sha256 && !seen.has(p.src.sha256)) { seen.add(p.src.sha256); bytes += p.src.bytes || 0; } }
  return { projects: ps.length, bytes };
}
/** هل يتسع الحفظ؟ excludeId = المشروع الذي سيُستبدل (لا يُحسب) */
export function checkQuota(rows, { videoBytes, thumbBytes, srcBytes = 0, srcSha = null, seconds = 15 }, excludeId = null) {
  if (!(videoBytes > 0) || videoBytes > videoLimit(seconds)) return { ok: false, code: "video_too_large", max: videoLimit(seconds) };
  if (!(thumbBytes > 0) || thumbBytes > LIMITS.maxThumbBytes) return { ok: false, code: "thumb_too_large", max: LIMITS.maxThumbBytes };
  if (srcBytes > LIMITS.maxSrcBytes) return { ok: false, code: "src_too_large", max: LIMITS.maxSrcBytes };
  const others = rows.filter((r) => r.id !== excludeId), u = usage(others);
  if (u.projects + 1 > LIMITS.maxProjects) return { ok: false, code: "too_many_projects", max: LIMITS.maxProjects };
  const shared = srcSha && others.some((r) => parsePrompt(r.prompt)?.src?.sha256 === srcSha);
  if (u.bytes + videoBytes + thumbBytes + (shared ? 0 : srcBytes) > LIMITS.maxTotalBytes) return { ok: false, code: "storage_full", max: LIMITS.maxTotalBytes, used: u.bytes };
  return { ok: true, used: u.bytes };
}
export const validSha = (s) => SHA.test(String(s || ""));

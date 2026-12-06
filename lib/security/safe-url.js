import "server-only";

/*
 * حماية من SSRF: لا نجلب إلا صوراً من مضيفات موثوقة (Supabase Storage)
 * ونرفض التحويلات والحجم الكبير والأنواع غير الصور.
 */
const MAX_BYTES = 15 * 1024 * 1024;

function allowedHosts() {
  const hosts = new Set();
  try {
    hosts.add(new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname);
  } catch {}
  (process.env.ALLOWED_IMAGE_HOSTS || "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean)
    .forEach((h) => hosts.add(h));
  return hosts;
}

export function assertSafeImageUrl(value) {
  let url;
  try {
    url = new URL(String(value));
  } catch {
    throw new Error("رابط الصورة غير صالح.");
  }

  if (url.protocol !== "https:") throw new Error("رابط الصورة يجب أن يكون https.");
  if (url.username || url.password) throw new Error("رابط الصورة غير مسموح.");
  if (url.port && url.port !== "443") throw new Error("رابط الصورة غير مسموح.");

  const host = url.hostname.toLowerCase();
  if (!allowedHosts().has(host)) throw new Error("مصدر الصورة غير مسموح.");

  return url.toString();
}

function detectType(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function fetchImageSafely(value, { timeoutMs = 20000, maxBytes = MAX_BYTES } = {}) {
  const url = assertSafeImageUrl(value);

  let response;
  try {
    response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    throw new Error(`تعذر الاتصال بصورة المنتج: ${error?.message || "خطأ غير معروف"}`);
  }

  if (!response.ok) throw new Error(`تعذر الوصول إلى صورة المنتج. HTTP ${response.status}`);

  const declared = Number(response.headers.get("content-length") || 0);
  if (declared && declared > maxBytes) throw new Error("حجم صورة المنتج كبير جداً.");

  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length) throw new Error("صورة المنتج فارغة.");
  if (buffer.length > maxBytes) throw new Error("حجم صورة المنتج كبير جداً.");

  const contentType = detectType(buffer);
  if (!contentType) throw new Error("نوع صورة المنتج غير مدعوم (PNG أو JPG أو WebP فقط).");

  return { buffer, contentType };
}

/** تنزيل صورة ناتجة من محرك التوليد: data:image فقط أو رابط https من مضيف مسموح (بدون تحويلات). */
export async function fetchGeneratedImage(value) {
  const v = String(value || "");
  if (/^data:image\/(png|jpeg|webp);base64,/i.test(v)) return fetch(v);
  return fetch(assertSafeImageUrl(v), { redirect: "error", signal: AbortSignal.timeout(30000), cache: "no-store" });
}

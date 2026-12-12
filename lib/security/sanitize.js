import "server-only";

/*
 * تنظيف النصوص القادمة من المستخدم قبل إرسالها لنماذج الذكاء الاصطناعي.
 * - يزيل محارف التحكم ومحارف قلب الاتجاه (Bidi override) والمحارف غير المرئية.
 * - يقص النص للحد الأقصى المسموح.
 */
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\u2060\uFEFF\u202A-\u202E\u2066-\u2069]/g;

export function cleanText(value, max = 120) {
  if (value === null || value === undefined) return "";
  const text = String(value)
    .replace(CONTROL, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, max);
}

export function cleanNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 10000000) return null;
  return n;
}

export const ALLOWED_FORMATS = ["1:1", "4:5", "9:16", "16:9"];

export function cleanFormat(value, fallback = "1:1") {
  return ALLOWED_FORMATS.includes(value) ? value : fallback;
}

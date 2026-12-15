import { createHash } from "node:crypto";

/*
 * دوال نقية (بلا مفاتيح ولا شبكة) لمسارات حفظ المنتج من الخادم.
 * FIELDS = نفس مفاتيح EMPTY_FORM في components/ProductForm.js (يتحقق منها اختبار tools/products/pure.test.mjs).
 */
export const FIELDS = ["name", "brand", "category", "price", "currency", "description", "specifications", "features", "barcode", "model_number", "product_type", "manufacturer", "country_of_origin", "size_or_volume", "ingredients", "warnings", "storage", "warranty", "uses", "target_audience"];
const LONG = new Set(["description", "specifications", "features", "ingredients", "warnings", "uses"]);
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‍⁠﻿‪-‮⁦-⁩]/g;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** معرّف UUID حتمي من (نوع، مستخدم، request_id): نفس الطلب = نفس المعرّف دائماً، فيصبح التكرار تعارض مفتاح ذرياً في القاعدة. */
export function detUuid(kind, userId, requestId) {
  const h = createHash("sha256").update(`zahla:${kind}:${userId}:${requestId}`).digest();
  h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

/** تنظيف الحقول المسموحة فقط. يرجع { row } أو { error }. أي مفتاح غير مسموح يُهمل (هوية/متجر/حالة/نقاط لا تُقبل أبداً). */
export function cleanFields(input, { requireName = true } = {}) {
  const src = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const row = {};
  for (const k of FIELDS) {
    if (!(k in src)) continue;
    const v = src[k];
    if (k === "price") {
      if (v === null || v === "" || v === undefined) { row.price = null; continue; }
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 10000000) return { error: "bad_price" };
      row.price = n; continue;
    }
    if (v === null || v === undefined) { row[k] = null; continue; }
    if (typeof v !== "string") return { error: "bad_field" };
    const t = v.replace(CONTROL, "").trim().slice(0, LONG.has(k) ? 4000 : 200);
    row[k] = t || null;
  }
  if (requireName && !row.name) return { error: "name_required" };
  if ("name" in row && !row.name) return { error: "name_required" };
  return { row };
}

/** رابط الصورة يجب أن يكون داخل مجلد المستخدم نفسه في bucket المنتجات (يمنع نسب صورة لا يملكها). */
export function imageUrlOk(url, supabaseUrl, userId) {
  if (url === null || url === undefined || url === "") return { ok: true, url: null };
  if (typeof url !== "string" || url.length > 600) return { ok: false };
  const base = String(supabaseUrl || "").replace(/\/+$/, "");
  const prefix = `${base}/storage/v1/object/public/products/${userId}/`;
  return url.startsWith(prefix) && !url.slice(prefix.length).includes("..") && !/[?#\s]/.test(url) ? { ok: true, url } : { ok: false };
}

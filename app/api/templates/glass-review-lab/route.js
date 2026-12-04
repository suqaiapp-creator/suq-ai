import { NextResponse } from "next/server";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { authorizeImageTemplate, TemplateAccessError } from "../../../../lib/templates/template-access";
import { loadTemplateProductImage, TemplateStorageError } from "../../../../lib/templates/template-storage";
import { processProductImage } from "../../../../lib/templates/product-image-processor";
import { selectValidatedProductImage } from "../../../../lib/templates/image-quality-validator";
import { inspectGlassCandidate } from "../../../../lib/templates/glass-review-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const API_VERSION = "1.0.0";
const MAX_REQUEST_BYTES = 2048;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 25000000;
const MAX_RESPONSE_BYTES = 3500000;
const MAX_PREVIEW_BYTES = 2400000;
const PREVIEW_KEYS = ["original_reference", "light", "dark", "neutral"];
const FIELDS = new Set(["product_id", "template_version_id", "source_sha256", "isolated_sha256", "material_hint"]);
const HASH = /^[a-f0-9]{64}$/;
const sha = buffer => createHash("sha256").update(buffer).digest("hex");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRAFT_IDS = new Set([
  "2fbff819-7ae3-470f-bdd7-a56e7f12ab90",
  "b11a263b-3b68-42ab-96ab-fdb865df5def",
]);
class GlassLabError extends Error {
  constructor(code, status, message) { super(message); this.code=code; this.status=status; }
}
const FORMATS = new Set(["jpeg", "png", "webp"]);
const SAFETY = Object.freeze({
  experimental: true, commercial_approved: false, requires_visual_review: true,
  openai_used: false, runway_used: false, ai_provider_cost_usd: 0,
  points_charged: 0, final_ad_created: false, storage_written: false, automatic_approval: false, approved: false, publish_allowed: false,
  alpha_adjusted: false, rgb_adjusted: false, glass_reconstructed: false, original_preserved: true,
});
let activeRequest = false;

function json(data, status = 200) {
  return NextResponse.json(data, { status, headers: {
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "Vary": "Cookie, Origin",
  }});
}
function reject(code, status, message) {
  throw new GlassLabError(code, status, message);
}
function isSameOrigin(request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}
async function readBody(request) {
  if ((request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "application/json") {
    reject("INVALID_CONTENT_TYPE", 415, "صيغة الطلب غير مدعومة");
  }
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_REQUEST_BYTES)) {
    reject("REQUEST_TOO_LARGE", 413, "حجم الطلب غير مسموح");
  }
  if (!request.body) reject("EMPTY_REQUEST", 400, "بيانات الطلب غير موجودة");
  const reader = request.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_REQUEST_BYTES) {
        await reader.cancel().catch(() => {});
        reject("REQUEST_TOO_LARGE", 413, "حجم الطلب أكبر من الحد المسموح");
      }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { reject("INVALID_JSON", 400, "بيانات JSON غير صالحة"); }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => !FIELDS.has(key))) {
    reject("INVALID_REQUEST", 400, "حقول الطلب غير صالحة");
  }
  if (typeof body.product_id !== "string" || !UUID.test(body.product_id) ||
      typeof body.template_version_id !== "string" || !UUID.test(body.template_version_id)) {
    reject("INVALID_IDS", 400, "معرف المنتج أو إصدار القالب غير صالح");
  }
  body.product_id = body.product_id.toLowerCase();
  body.template_version_id = body.template_version_id.toLowerCase();
  if (!DRAFT_IDS.has(body.template_version_id)) {
    reject("VISION_LAB_DRAFT_REQUIRED", 403, "المختبر متاح للإصدارات التجريبية V3 وV4 فقط");
  }
  if (typeof body.source_sha256 !== "string" || !HASH.test(body.source_sha256) ||
      typeof body.isolated_sha256 !== "string" || !HASH.test(body.isolated_sha256) ||
      !["glass", "translucent", "unknown"].includes(body.material_hint)) {
    reject("INVALID_REVIEW_IDENTITY", 400, "حدد نوع المادة وبصمتي الصورة ونتيجة Sharp");
  }
  return body;
}

async function inspectImage(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    reject("INVALID_SOURCE_IMAGE", 400, "حجم صورة المنتج غير صالح");
  }
  const meta = await sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: "error" }).metadata();
  if (!FORMATS.has(meta.format) || !meta.width || !meta.height ||
      meta.width * meta.height > MAX_IMAGE_PIXELS || (meta.pages ?? 1) !== 1) {
    reject("INVALID_SOURCE_IMAGE", 400, "صيغة أو أبعاد صورة المنتج غير مدعومة");
  }
  return meta;
}

async function validateCandidate(original, isolated) {
  const m = await inspectImage(isolated);
  if (m.format !== "png" || m.hasAlpha !== true) return false;
  const validation = await selectValidatedProductImage({
    originalBuffer: Buffer.from(original), processedBuffer: isolated,
  });
  return validation?.metadata?.processed === true && validation?.metadata?.quality?.passed === true &&
    Buffer.isBuffer(validation.buffer) && validation.buffer.equals(isolated);
}

// Opaque review images only: never expose them as reusable cutouts.
async function serializePreviews(previews) {
  if (!previews || Object.keys(previews).length !== PREVIEW_KEYS.length) {
    reject("GLASS_PREVIEWS_INVALID", 422, "معاينات الزجاج غير مكتملة");
  }
  let total = 0;
  const output = {};
  for (const key of PREVIEW_KEYS) {
    const buffer = previews[key];
    if (!Buffer.isBuffer(buffer) || !buffer.length) {
      reject("GLASS_PREVIEWS_INVALID", 422, "معاينات الزجاج غير مكتملة");
    }
    total += buffer.length;
    if (total > MAX_PREVIEW_BYTES) reject("GLASS_RESPONSE_TOO_LARGE", 413, "حجم معاينات الزجاج أكبر من الحد المسموح");
    const meta = await sharp(buffer, { limitInputPixels: 768 * 768, failOn: "error" }).metadata();
    if (meta.format !== "png" || meta.hasAlpha || !meta.width || !meta.height ||
        meta.width > 768 || meta.height > 768 || (meta.pages ?? 1) !== 1) {
      reject("GLASS_PREVIEWS_INVALID", 422, "صيغة معاينة الزجاج غير صالحة");
    }
    output[key] = { mime_type: "image/png", base64: buffer.toString("base64"),
      width: meta.width, height: meta.height, bytes: buffer.length };
  }
  return output;
}

export async function POST(request) {
  let stage = "request_validation", ownsLock = false;
  const start = Date.now();
  try {
    if (!isSameOrigin(request)) reject("INVALID_ORIGIN", 403, "مصدر الطلب غير مصرح به");
    const body = await readBody(request);
    stage = "authorize_template";
    const access = await authorizeImageTemplate({ productId: body.product_id,
      templateVersionId: body.template_version_id, allowDraftPreview: true });
    if (access?.authorized !== true || access?.profile?.is_super_admin !== true ||
        access?.version?.status !== "draft" || access.version.id !== body.template_version_id ||
        access?.product?.id !== body.product_id || !DRAFT_IDS.has(access.version.id)) {
      reject("GLASS_LAB_FORBIDDEN", 403, "مختبر الزجاج متاح للسوبر أدمن في الإصدارات التجريبية فقط");
    }
    if (activeRequest) reject("GLASS_LAB_BUSY", 429, "المختبر مشغول بتجربة أخرى");
    if (process.memoryUsage().rss >= 1200 * 1024 * 1024)
      reject("GLASS_LAB_MEMORY_GUARD", 503, "تم بلوغ حد الذاكرة الاحترازي");
    activeRequest = true; ownsLock = true;
    stage = "load_product_image";
    const image = await loadTemplateProductImage(access);
    try { await inspectImage(image?.buffer); }
    catch { reject("INVALID_SOURCE_IMAGE", 400, "تعذر قراءة صورة المنتج"); }
    const original = Buffer.from(image.buffer);
    if (sha(original) !== body.source_sha256)
      reject("SOURCE_CHANGED", 409, "تغيرت صورة المنتج؛ أعد المقارنة الأساسية");
    stage = "recompute_sharp";
    const candidate = await processProductImage(Buffer.from(original), { removeWhiteBackground: true });
    if (candidate?.metadata?.processed !== true || !Buffer.isBuffer(candidate.buffer))
      reject("NO_SHARP_ISOLATION", 422, "لا توجد نتيجة Sharp للمراجعة؛ استخدم الصورة الأصلية أو أعد المقارنة");
    const isolated = candidate.buffer;
    if (sha(isolated) !== body.isolated_sha256)
      reject("ISOLATION_CHANGED", 409, "تغيرت نتيجة Sharp؛ أعد المقارنة الأساسية");
    stage = "validate_candidate";
    if (!await validateCandidate(original, isolated))
      reject("ISOLATION_REJECTED", 422, "نتيجة العزل لم تجتز الفحص التقني");
    stage = "glass_review";
    const result = await inspectGlassCandidate(original, isolated, {
      access, materialHint: body.material_hint,
      expectedSourceSha256: body.source_sha256, expectedIsolatedSha256: body.isolated_sha256,
    });
    const report = result?.metadata;
    if (sha(image.buffer) !== body.source_sha256 || sha(original) !== body.source_sha256 ||
        sha(isolated) !== body.isolated_sha256)
      reject("SOURCE_INTEGRITY_FAILED", 500, "تعذر التحقق من سلامة الصور المرجعية");
    if (!report) reject("GLASS_REVIEW_FAILED", 500, "تعذر فحص الزجاج");
    if (report.review_ready !== true) {
      const status = report.reason === "lab_busy" ? 429 : report.reason === "rss_guard_reached" ? 503 : 422;
      return json({ success: false, code: "GLASS_REVIEW_UNAVAILABLE", error: "تعذر تجهيز معاينات الزجاج وفق شروط الفحص", stage,
        metadata: { ...report, ...SAFETY }, ...SAFETY }, status);
    }
    if (report.source_sha256 !== body.source_sha256 || report.isolated_sha256 !== body.isolated_sha256 ||
        report.material_hint !== body.material_hint)
      reject("GLASS_IDENTITY_MISMATCH", 409, "نتيجة المراجعة لا تطابق الصور المطلوبة");
    stage = "prepare_display";
    const previews = await serializePreviews(result.previews);
    const response = {
      success: true, api_version: API_VERSION, engine: "sharp", mode: "review_only",
      product: { id: access.product.id, name: access.product.name },
      template: { version_id: access.version.id, version_number: access.version.version_number, status: "draft" },
      source_sha256: body.source_sha256, isolated_sha256: body.isolated_sha256,
      previews,
      metadata: { ...report, ...SAFETY, technical_passed: true, preview_only: true,
        display_only: true, external_upload_used: false,
        concurrency_scope: "one_glass_request_per_process_not_global",
        total_request_ms: Date.now() - start },
    };
    if (Buffer.byteLength(JSON.stringify(response), "utf8") > MAX_RESPONSE_BYTES)
      reject("GLASS_RESPONSE_TOO_LARGE", 413, "حجم معاينات الزجاج أكبر من الحد المسموح");
    return json(response);
  } catch (error) {
    if (error instanceof GlassLabError || error instanceof TemplateAccessError || error instanceof TemplateStorageError) {
      return json({ success: false, code: error.code, error: error.message, stage, ...SAFETY },
        Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500);
    }
    console.error("[Zahla Glass Review Lab]", stage, "Unexpected failure");
    return json({ success: false, code: "GLASS_LAB_FAILED", error: "تعذر إكمال تجربة الزجاج", stage, ...SAFETY }, 500);
  } finally { if (ownsLock) activeRequest = false; }
}

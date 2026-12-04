import { NextResponse } from "next/server";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { authorizeImageTemplate, TemplateAccessError } from "../../../../lib/templates/template-access";
import { loadTemplateProductImage, TemplateStorageError } from "../../../../lib/templates/template-storage";
import { enhanceSourceImage } from "../../../../lib/templates/image-enhancement-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const API_VERSION = "1.0.0";
const MAX_REQUEST_BYTES = 2048;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 25000000;
const MAX_RESPONSE_BYTES = 3500000;
const MAX_PREVIEW_BYTES = 2400000;
const FIELDS = new Set(["product_id", "template_version_id", "source_sha256", "material_hint", "refine_detail"]);
const HASH = /^[a-f0-9]{64}$/;
const sha = buffer => createHash("sha256").update(buffer).digest("hex");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRAFT_IDS = new Set([
  "2fbff819-7ae3-470f-bdd7-a56e7f12ab90",
  "b11a263b-3b68-42ab-96ab-fdb865df5def",
]);
class EnhancementLabError extends Error {
  constructor(code, status, message) { super(message); this.code=code; this.status=status; }
}
const FORMATS = new Set(["jpeg", "png", "webp"]);
const SAFETY = Object.freeze({
  experimental: true, commercial_approved: false, requires_visual_review: true,
  openai_used: false, runway_used: false, ai_provider_cost_usd: 0,
  points_charged: 0, final_ad_created: false, storage_written: false, automatic_approval: false, approved: false, publish_allowed: false,
  alpha_adjusted: false, glass_reconstructed: false, original_preserved: true,
  generative_ai_used: false, source_details_recovered: false, background_removed: false,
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
  throw new EnhancementLabError(code, status, message);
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
      !["opaque", "glass", "translucent", "unknown"].includes(body.material_hint) ||
      (body.refine_detail !== undefined && typeof body.refine_detail !== "boolean")) {
    reject("INVALID_REVIEW_IDENTITY", 400, "حدد نوع المادة وبصمة الصورة وخيار الحدة بشكل صحيح");
  }
  return body;
}

async function inspectImage(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    reject("INVALID_SOURCE_IMAGE", 400, "حجم صورة المنتج غير صالح");
  }
  const meta = await sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: "error" }).metadata();
  if (!FORMATS.has(meta.format) || !Number.isSafeInteger(meta.width) || !Number.isSafeInteger(meta.height) ||
      meta.width < 1 || meta.height < 1 ||
      meta.width * meta.height > MAX_IMAGE_PIXELS || (meta.pages ?? 1) !== 1) {
    reject("INVALID_SOURCE_IMAGE", 400, "صيغة أو أبعاد صورة المنتج غير مدعومة");
  }
  return meta;
}

// Display-only previews; the enhanced full-resolution buffer is never saved.
async function displayImage(buffer) {
  const display = await sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: "error" })
    .rotate().toColourspace("srgb")
    .resize({ width: 768, height: 768, fit: "inside", withoutEnlargement: true })
    .png({ compressionLevel: 6 }).toBuffer();
  if (display.length > MAX_PREVIEW_BYTES)
    reject("ENHANCEMENT_RESPONSE_TOO_LARGE", 413, "حجم المعاينة أكبر من الحد المسموح");
  const m = await sharp(display, { limitInputPixels: 768 * 768, failOn: "error" }).metadata();
  if (m.format !== "png" || !m.width || !m.height || m.width > 768 || m.height > 768)
    reject("INVALID_DISPLAY", 500, "تعذر تجهيز صورة المعاينة");
  return { mime_type: "image/png", base64: display.toString("base64"),
    width: m.width, height: m.height, bytes: display.length };
}

const SKIP_REASONS = new Set([
  "source_resolution_sufficient", "source_too_small_request_better_photo",
  "alpha_source_preserved_without_enhancement", "upscale_not_suitable",
]);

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
      reject("ENHANCEMENT_LAB_FORBIDDEN", 403, "مختبر تحسين الصور متاح للسوبر أدمن في الإصدارات التجريبية فقط");
    }
    if (activeRequest) reject("ENHANCEMENT_LAB_BUSY", 429, "المختبر مشغول بتجربة أخرى");
    if (process.memoryUsage().rss >= 1200 * 1024 * 1024)
      reject("ENHANCEMENT_MEMORY_GUARD", 503, "تم بلوغ حد الذاكرة الاحترازي");
    activeRequest = true; ownsLock = true;
    stage = "load_product_image";
    const image = await loadTemplateProductImage(access);
    try { await inspectImage(image?.buffer); }
    catch { reject("INVALID_SOURCE_IMAGE", 400, "تعذر قراءة صورة المنتج"); }
    const original = Buffer.from(image.buffer);
    if (sha(original) !== body.source_sha256)
      reject("SOURCE_CHANGED", 409, "تغيرت صورة المنتج؛ أعد المقارنة الأساسية");
    stage = "enhance_original";
    const refineDetail = body.material_hint === "opaque" && body.refine_detail === true;
    const result = await enhanceSourceImage(original, {
      access, materialHint: body.material_hint, expectedSourceSha256: body.source_sha256,
      refineDetail,
    });
    const report = result?.metadata;
    if (sha(original) !== body.source_sha256 || sha(image.buffer) !== body.source_sha256)
      reject("SOURCE_INTEGRITY_FAILED", 500, "تعذر التحقق من سلامة الصورة الأصلية");
    if (!report) reject("ENHANCEMENT_FAILED", 500, "تعذر تحسين الصورة");
    const processed = report.processed === true && report.enhancement_available === true;
    const skipped = report.processed === false && report.enhancement_available === false &&
      SKIP_REASONS.has(report.reason) && result.buffer === null;
    if (!processed && !skipped) {
      const status = report.reason === "lab_busy" ? 429 : report.reason === "rss_guard_reached" ? 503 :
        report.reason === "source_identity_mismatch" ? 409 : report.reason === "forbidden" ? 403 : 422;
      return json({ success: false, code: "ENHANCEMENT_UNAVAILABLE", error: "تعذر تجهيز معاينة التحسين وفق شروط الفحص",
        stage, metadata: { ...report, ...SAFETY }, ...SAFETY }, status);
    }
    if (report.source_sha256 !== body.source_sha256 || report.material_hint !== body.material_hint)
      reject("ENHANCEMENT_IDENTITY_MISMATCH", 409, "نتيجة التحسين لا تطابق الصورة المطلوبة");
    if (processed) {
      stage = "validate_enhanced_image";
      if (!Buffer.isBuffer(result.buffer) || sha(result.buffer) !== report.output_sha256)
        reject("ENHANCEMENT_HASH_MISMATCH", 500, "تعذر التحقق من بصمة الصورة المحسنة");
      const m = await inspectImage(result.buffer);
      if (m.format !== "png" || m.hasAlpha || m.width > 1600 || m.height > 1600 ||
          m.width * m.height > 2560000 || m.width !== report.output?.width ||
          m.height !== report.output?.height || result.buffer.length !== report.output?.bytes ||
          report.detail_adjustment_enabled !== refineDetail || report.alpha_adjusted !== false ||
          (body.material_hint !== "opaque" && report.detail_adjusted_pixels !== 0))
        reject("ENHANCEMENT_OUTPUT_INVALID", 422, "الصورة المحسنة لم تحقق شروط المعاينة");
    }
    stage = "prepare_display";
    const previews = { original_reference: await displayImage(original),
      enhanced: processed ? await displayImage(result.buffer) : null };
    if (previews.original_reference.bytes + (previews.enhanced?.bytes ?? 0) > MAX_PREVIEW_BYTES)
      reject("ENHANCEMENT_RESPONSE_TOO_LARGE", 413, "حجم المعاينات أكبر من الحد المسموح");
    const response = {
      success: true, api_version: API_VERSION, mode: "review_only", engine: "sharp",
      product: { id: access.product.id, name: access.product.name },
      template: { version_id: access.version.id, version_number: access.version.version_number, status: "draft" },
      source_sha256: body.source_sha256, output_sha256: processed ? report.output_sha256 : null,
      previews,
      metadata: { ...report, ...SAFETY, processed, enhancement_available: processed,
        technical_passed: processed ? true : null, preview_only: true, display_only: true,
        original_photo_only: true, external_upload_used: false,
        detail_refinement_requested: body.refine_detail === true,
        concurrency_scope: "one_enhancement_request_per_process_not_global",
        total_request_ms: Date.now() - start },
    };
    if (Buffer.byteLength(JSON.stringify(response), "utf8") > MAX_RESPONSE_BYTES)
      reject("ENHANCEMENT_RESPONSE_TOO_LARGE", 413, "حجم المعاينات أكبر من الحد المسموح");
    return json(response);
  } catch (error) {
    if (error instanceof EnhancementLabError || error instanceof TemplateAccessError || error instanceof TemplateStorageError) {
      return json({ success: false, code: error.code, error: error.message, stage, ...SAFETY },
        Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500);
    }
    console.error("[Zahla Image Enhancement Lab]", stage, "Unexpected failure");
    return json({ success: false, code: "ENHANCEMENT_LAB_FAILED", error: "تعذر إكمال تجربة تحسين الصور", stage, ...SAFETY }, 500);
  } finally { if (ownsLock) activeRequest = false; }
}

import { NextResponse } from "next/server";
import sharp from "sharp";
import { authorizeImageTemplate, TemplateAccessError } from "../../../../lib/templates/template-access";
import { loadTemplateProductImage, TemplateStorageError } from "../../../../lib/templates/template-storage";
import { compareProductIsolation, VisionLabError } from "../../../../lib/templates/vision-lab";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const API_VERSION = "1.0.0";
const MAX_REQUEST_BYTES = 2048;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 25000000;
const MAX_DISPLAY_BYTES = 750000;
const MAX_RESPONSE_BYTES = 3500000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRAFT_IDS = new Set([
  "2fbff819-7ae3-470f-bdd7-a56e7f12ab90",
  "b11a263b-3b68-42ab-96ab-fdb865df5def",
]);
const FIELDS = new Set(["product_id", "template_version_id"]);
const FORMATS = new Set(["jpeg", "png", "webp"]);
const SAFETY = Object.freeze({
  experimental: true, commercial_approved: false, requires_visual_review: true,
  openai_used: false, runway_used: false, ai_provider_cost_usd: 0,
  points_charged: 0, final_ad_created: false,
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
  throw new VisionLabError(code, status, message);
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

// Only transport thumbnails are resized. The lab receives the original file bytes.
// PNG preserves alpha and does not apply lossy compression. Do not store or sign these images.
async function displayImage(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  try {
    const meta = await inspectImage(buffer);
    const oriented = meta.orientation >= 5 && meta.orientation <= 8;
    const sourceWidth = oriented ? meta.height : meta.width;
    const sourceHeight = oriented ? meta.width : meta.height;
    for (const size of [1024, 768, 512, 384]) {
      const { data, info } = await sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: "error" })
        .rotate().resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
        .png({ compressionLevel: 6 }).toBuffer({ resolveWithObject: true });
      if (data.length <= MAX_DISPLAY_BYTES) {
        return { mime_type: "image/png", base64: data.toString("base64"),
          width: info.width, height: info.height, bytes: data.length,
          resized: sourceWidth !== info.width || sourceHeight !== info.height,
          source_width: sourceWidth, source_height: sourceHeight };
      }
    }
  } catch { /* An unavailable display image never changes the isolation result. */ }
  return null;
}

export async function POST(request) {
  let stage = "request_validation";
  let ownsLock = false;
  const startedAt = Date.now();
  try {
    if (!isSameOrigin(request)) reject("INVALID_ORIGIN", 403, "مصدر الطلب غير مصرح به");
    const body = await readBody(request);
    stage = "authorize_template";
    const access = await authorizeImageTemplate({ productId: body.product_id,
      templateVersionId: body.template_version_id, allowDraftPreview: true });
    if (access?.authorized !== true || access?.profile?.is_super_admin !== true ||
        access?.version?.status !== "draft" || access.version.id !== body.template_version_id ||
        access?.product?.id !== body.product_id || !DRAFT_IDS.has(access.version.id)) {
      reject("VISION_LAB_FORBIDDEN", 403, "المختبر متاح للسوبر أدمن فقط");
    }
    // A per-process guard; not a distributed lock across Vercel instances.
    if (activeRequest) reject("VISION_LAB_BUSY", 429, "المختبر مشغول بتجربة أخرى");
    activeRequest = true;
    ownsLock = true;
    stage = "load_product_image";
    const image = await loadTemplateProductImage(access);
    try { await inspectImage(image?.buffer); }
    catch (error) {
      if (error instanceof VisionLabError) throw error;
      reject("INVALID_SOURCE_IMAGE", 400, "تعذر قراءة صورة المنتج");
    }
    stage = "compare_isolation";
    const comparison = await compareProductIsolation({ access, originalBuffer: image.buffer });
    stage = "prepare_display";
    const originalDisplay = await displayImage(comparison.original.buffer);
    const candidates = [];
    for (const candidate of comparison.candidates) {
      const display = await displayImage(candidate.buffer);
      candidates.push({ engine: candidate.engine, metadata: candidate.metadata,
        display_image: display, display_available: display !== null });
    }
    const response = {
      success: true, api_version: API_VERSION,
      product: { id: access.product.id, name: access.product.name },
      template: { version_id: access.version.id, version_number: access.version.version_number, status: "draft" },
      original: { bytes: comparison.original.bytes, sha256: comparison.original.sha256,
        display_image: originalDisplay, display_available: originalDisplay !== null },
      candidates,
      metadata: { ...comparison.metadata, ...SAFETY, automatic_selection: false,
        winner: null, storage_written: false, display_only: true,
        max_display_bytes_per_image: MAX_DISPLAY_BYTES, total_request_ms: Date.now() - startedAt },
    };
    if (Buffer.byteLength(JSON.stringify(response), "utf8") > MAX_RESPONSE_BYTES) {
      reject("VISION_LAB_RESPONSE_TOO_LARGE", 413, "حجم معاينات المقارنة أكبر من الحد المسموح");
    }
    return json(response);
  } catch (error) {
    if (error instanceof VisionLabError || error instanceof TemplateAccessError || error instanceof TemplateStorageError) {
      return json({ success: false, code: error.code, error: error.message, stage, ...SAFETY }, error.status);
    }
    console.error("[Zahla Vision Lab]", stage, "Unexpected failure");
    return json({ success: false, code: "VISION_LAB_FAILED", error: "تعذر إكمال تجربة العزل", stage, ...SAFETY }, 500);
  } finally {
    if (ownsLock) activeRequest = false;
  }
}

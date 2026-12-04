import { NextResponse } from "next/server";
import sharp from "sharp";
import { authorizeImageTemplate, TemplateAccessError } from "../../../../lib/templates/template-access";
import { loadTemplateProductImage, TemplateStorageError } from "../../../../lib/templates/template-storage";
import { processProductImage } from "../../../../lib/templates/product-image-processor";
import { inspectEdgeDecontamination } from "../../../../lib/templates/edge-decontamination-engine";
import { inspectMicroArtifacts } from "../../../../lib/templates/micro-artifact-cleaner";
import { inspectPrecisionEdges } from "../../../../lib/templates/precision-edge-engine";
import { selectValidatedProductImage } from "../../../../lib/templates/image-quality-validator";
import { createHash } from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const API_VERSION = "1.2.0";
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
const FIELDS = new Set(["product_id", "template_version_id", "mode", "source_sha256",
  "isolated_sha256", "selected_ids", "confirm_opaque_product",
  "gap_selected_ids", "gap_output_sha256", "confirm_selected_artifacts",
  "base_stage", "edge_base_sha256", "micro_selected_ids", "micro_output_sha256", "confirm_edge_color_preview"]);
const HASH = /^[a-f0-9]{64}$/;
const sha = buffer => createHash("sha256").update(buffer).digest("hex");
class EdgeLabError extends Error {
  constructor(code, status, message) { super(message); this.code=code; this.status=status; }
}
const FORMATS = new Set(["jpeg", "png", "webp"]);
const SAFETY = Object.freeze({
  experimental: true, commercial_approved: false, requires_visual_review: true,
  openai_used: false, runway_used: false, ai_provider_cost_usd: 0,
  points_charged: 0, final_ad_created: false, storage_written: false, automatic_approval: false,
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
  throw new EdgeLabError(code, status, message);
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
  if (!["analyze", "preview", "micro_analyze", "micro_preview", "decontam_analyze", "decontam_preview"].includes(body.mode) ||
      typeof body.source_sha256 !== "string" || !HASH.test(body.source_sha256) ||
      typeof body.isolated_sha256 !== "string" || !HASH.test(body.isolated_sha256)) {
    reject("INVALID_REVIEW_IDENTITY", 400, "بيانات وضع التجربة أو بصمة الصور غير صالحة");
  }
  const micro = body.mode.startsWith("micro_");
  const validIds = (ids, pattern) => Array.isArray(ids) && ids.length >= 1 &&
    ids.length <= 4 && new Set(ids).size === ids.length &&
    ids.every(id => typeof id === "string" && pattern.test(id));
  const gapPattern = /^gap-[0-9]{1,7}$/;
  const decontam = body.mode.startsWith("decontam_");
  const edgeFields = ["base_stage", "edge_base_sha256", "micro_selected_ids", "micro_output_sha256", "confirm_edge_color_preview"];
  if (!decontam && edgeFields.some(key => key in body))
    reject("INVALID_REQUEST", 400, "حقول تصحيح ألوان الحواف غير مسموحة في هذا الوضع");
  if (decontam) {
    const stage = body.base_stage;
    if (!["sharp", "gap", "micro"].includes(stage) ||
        typeof body.edge_base_sha256 !== "string" || !HASH.test(body.edge_base_sha256) ||
        body.confirm_opaque_product !== true || "selected_ids" in body)
      reject("INVALID_EDGE_BASE", 400, "حدد نتيجة العزل المرجعية وأكد أن المنتج غير شفاف");
    if (body.mode === "decontam_preview" ? body.confirm_edge_color_preview !== true : "confirm_edge_color_preview" in body)
      reject("EDGE_COLOR_CONFIRMATION_REQUIRED", 400, "أكد مراجعة تصحيح ألوان الحواف قبل المعاينة");
    if (stage === "sharp") {
      if (body.edge_base_sha256 !== body.isolated_sha256 ||
          ["gap_selected_ids", "gap_output_sha256", "micro_selected_ids", "micro_output_sha256", "confirm_selected_artifacts"].some(key => key in body))
        reject("INVALID_EDGE_BASE", 400, "مرجع Sharp غير مطابق أو توجد حقول معالجة زائدة");
    } else {
      if (!validIds(body.gap_selected_ids, gapPattern) || typeof body.gap_output_sha256 !== "string" || !HASH.test(body.gap_output_sha256))
        reject("GAP_REVIEW_REQUIRED", 400, "راجع نتيجة تنظيف الفراغات أولاً");
      if (stage === "gap") {
        if (body.edge_base_sha256 !== body.gap_output_sha256 ||
            ["micro_selected_ids", "micro_output_sha256", "confirm_selected_artifacts"].some(key => key in body))
          reject("INVALID_EDGE_BASE", 400, "مرجع تنظيف الفراغات غير مطابق");
      } else if (body.confirm_selected_artifacts !== true || !validIds(body.micro_selected_ids, /^speck-[0-9]{1,7}$/) ||
          typeof body.micro_output_sha256 !== "string" || !HASH.test(body.micro_output_sha256) || body.edge_base_sha256 !== body.micro_output_sha256) {
        reject("MICRO_REVIEW_REQUIRED", 400, "راجع نتيجة تنظيف البقايا وأكد تطابقها");
      }
    }
  } else if (micro) {
    // Only reconstruct a previously reviewed gap preview, never accept client image bytes.
    if (body.confirm_opaque_product !== true || !validIds(body.gap_selected_ids, gapPattern) ||
        typeof body.gap_output_sha256 !== "string" || !HASH.test(body.gap_output_sha256))
      reject("GAP_REVIEW_REQUIRED", 400, "راجع نتيجة تنظيف الفراغات أولاً وأكد تطابقها");
    if (body.mode === "micro_analyze") {
      if ("selected_ids" in body || "confirm_selected_artifacts" in body)
        reject("INVALID_ANALYZE_FIELDS", 400, "لا تُرسل خيارات حذف البقايا أثناء التحليل");
    } else if (body.confirm_selected_artifacts !== true || !validIds(body.selected_ids, /^speck-[0-9]{1,7}$/)) {
      reject("INVALID_MICRO_SELECTION", 400, "اختر البقايا وأكد أنها ليست جزءاً حقيقياً من المنتج");
    }
  } else {
    if (["gap_selected_ids", "gap_output_sha256", "confirm_selected_artifacts"].some(key => key in body))
      reject("INVALID_REQUEST", 400, "حقول تنظيف البقايا غير مسموحة في هذا الوضع");
    if (body.mode === "analyze") {
      if ("selected_ids" in body || "confirm_opaque_product" in body)
        reject("INVALID_ANALYZE_FIELDS", 400, "لا تُرسل خيارات الحذف أثناء التحليل");
    } else if (body.confirm_opaque_product !== true || !validIds(body.selected_ids, gapPattern)) {
      reject("INVALID_REVIEW_SELECTION", 400, "أكد أن المنتج غير شفاف واختر من منطقة إلى أربع مناطق للمراجعة");
    }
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

// Recompute Sharp from the authorized stored source; never accept a client mask or URL.
async function validateCandidate(original, isolated) {
  const m = await inspectImage(isolated);
  if (m.format !== "png" || m.hasAlpha !== true) return false;
  const validation = await selectValidatedProductImage({
    originalBuffer: Buffer.from(original), processedBuffer: isolated,
  });
  return validation?.metadata?.processed === true && validation?.metadata?.quality?.passed === true &&
    Buffer.isBuffer(validation.buffer) && validation.buffer.equals(isolated);
}

// Run the micro cleaner on the full-resolution gap-cleaned PNG, not its display thumbnail.
async function runMicroLab(body, access, original, isolated, start) {
  const gap = await inspectPrecisionEdges(original, isolated, {
    access, mode: "preview", confirmOpaqueProduct: true,
    expectedSourceSha256: body.source_sha256, expectedIsolatedSha256: body.isolated_sha256,
    selectedIds: body.gap_selected_ids,
  });
  if (gap?.metadata?.processed !== true || !Buffer.isBuffer(gap.buffer))
    reject("GAP_RECONSTRUCTION_FAILED", 422, "تعذر إعادة إنتاج تنظيف الفراغات؛ أعد المعاينة");
  const base = gap.buffer;
  if (sha(base) !== body.gap_output_sha256 || gap.metadata.output_sha256 !== body.gap_output_sha256)
    reject("GAP_PREVIEW_CHANGED", 409, "تغيرت نتيجة تنظيف الفراغات؛ أعد المعاينة قبل تنظيف البقايا");
  if (!await validateCandidate(original, base))
    reject("GAP_QUALITY_REJECTED", 422, "نتيجة تنظيف الفراغات لم تجتز الفحص التقني");
  const result = await inspectMicroArtifacts(original, base, {
    access, mode: body.mode === "micro_analyze" ? "analyze" : "preview",
    confirmOpaqueProduct: body.confirm_opaque_product,
    confirmSelectedArtifacts: body.confirm_selected_artifacts,
    expectedSourceSha256: body.source_sha256, expectedIsolatedSha256: body.gap_output_sha256,
    selectedIds: body.selected_ids,
  });
  const report = result?.metadata;
  if (!report || report.source_sha256 !== body.source_sha256 ||
      report.isolated_sha256 !== body.gap_output_sha256)
    reject("MICRO_ANALYSIS_REJECTED", 422, "تعذر تحليل البقايا أو تحقق شروط المعالجة");
  let cleaned = null, technicalPassed = null;
  if (body.mode === "micro_preview" && report.processed === true && Buffer.isBuffer(result.buffer)) {
    technicalPassed = await validateCandidate(original, result.buffer);
    if (technicalPassed) cleaned = result.buffer;
  }
  if (sha(original) !== body.source_sha256 || sha(isolated) !== body.isolated_sha256 ||
      sha(base) !== body.gap_output_sha256)
    reject("SOURCE_INTEGRITY_FAILED", 500, "تعذر التحقق من سلامة الصور المرجعية");
  const beforeDisplay = await displayImage(base);
  const afterDisplay = cleaned ? await displayImage(cleaned) : null;
  const response = {
    success: true, api_version: API_VERSION, mode: body.mode, engine: "sharp",
    product: { id: access.product.id, name: access.product.name },
    template: { version_id: access.version.id, version_number: access.version.version_number, status: "draft" },
    source_sha256: body.source_sha256, isolated_sha256: body.isolated_sha256,
    gap_output_sha256: body.gap_output_sha256, gap_selected_ids: body.gap_selected_ids,
    before_image: beforeDisplay, after_image: afterDisplay,
    metadata: { ...report, ...SAFETY, technical_passed: technicalPassed,
      preview_available: afterDisplay !== null, before_available: beforeDisplay !== null,
      approved: false, total_request_ms: Date.now() - start },
  };
  if (Buffer.byteLength(JSON.stringify(response), "utf8") > MAX_RESPONSE_BYTES)
    reject("EDGE_RESPONSE_TOO_LARGE", 413, "حجم معاينات البقايا أكبر من الحد المسموح");
  return json(response);
}

// Reconstruct the selected full-resolution reference from the authorized stored
// image. No browser-supplied image bytes or thumbnails are accepted.
async function runDecontaminationLab(body, access, original, isolated, start) {
  let base = isolated;
  if (body.base_stage !== "sharp") {
    const gap = await inspectPrecisionEdges(original, isolated, {
      access, mode: "preview", confirmOpaqueProduct: true,
      expectedSourceSha256: body.source_sha256, expectedIsolatedSha256: body.isolated_sha256,
      selectedIds: body.gap_selected_ids,
    });
    if (gap?.metadata?.processed !== true || !Buffer.isBuffer(gap.buffer))
      reject("GAP_RECONSTRUCTION_FAILED", 422, "تعذر إعادة إنتاج تنظيف الفراغات");
    if (sha(gap.buffer) !== body.gap_output_sha256 || gap.metadata.output_sha256 !== body.gap_output_sha256)
      reject("GAP_PREVIEW_CHANGED", 409, "تغيرت نتيجة تنظيف الفراغات؛ أعد المعاينة");
    if (!await validateCandidate(original, gap.buffer))
      reject("GAP_QUALITY_REJECTED", 422, "نتيجة تنظيف الفراغات لم تجتز الفحص التقني");
    base = gap.buffer;
    if (body.base_stage === "micro") {
      const micro = await inspectMicroArtifacts(original, base, {
        access, mode: "preview", confirmOpaqueProduct: true, confirmSelectedArtifacts: true,
        expectedSourceSha256: body.source_sha256, expectedIsolatedSha256: body.gap_output_sha256,
        selectedIds: body.micro_selected_ids,
      });
      if (micro?.metadata?.processed !== true || !Buffer.isBuffer(micro.buffer))
        reject("MICRO_RECONSTRUCTION_FAILED", 422, "تعذر إعادة إنتاج تنظيف البقايا");
      if (sha(micro.buffer) !== body.micro_output_sha256 || micro.metadata.output_sha256 !== body.micro_output_sha256)
        reject("MICRO_PREVIEW_CHANGED", 409, "تغيرت نتيجة تنظيف البقايا؛ أعد المعاينة");
      if (!await validateCandidate(original, micro.buffer))
        reject("MICRO_QUALITY_REJECTED", 422, "نتيجة تنظيف البقايا لم تجتز الفحص التقني");
      base = micro.buffer;
    }
  }
  if (sha(base) !== body.edge_base_sha256)
    reject("EDGE_BASE_CHANGED", 409, "تغيرت نتيجة العزل المرجعية");
  const result = await inspectEdgeDecontamination(original, base, {
    access, mode: body.mode === "decontam_analyze" ? "analyze" : "preview",
    confirmOpaqueProduct: body.confirm_opaque_product,
    confirmEdgeColorPreview: body.confirm_edge_color_preview,
    expectedSourceSha256: body.source_sha256, expectedIsolatedSha256: body.edge_base_sha256,
  });
  const report = result?.metadata;
  if (!report || report.source_sha256 !== body.source_sha256 || report.isolated_sha256 !== body.edge_base_sha256)
    reject("DECONTAM_ANALYSIS_REJECTED", 422, "تعذر تحليل ألوان الحواف أو تحقق شروط المعالجة");
  let cleaned = null, technicalPassed = null;
  if (body.mode === "decontam_preview" && report.processed === true && Buffer.isBuffer(result.buffer)) {
    // Independently verify that every alpha value and all opaque pixels remain
    // unchanged, as promised by this experimental color-only stage.
    technicalPassed = report.output_sha256 === sha(result.buffer) &&
      await verifyColorOnly(base, result.buffer, report.adjusted_pixels) &&
      await validateCandidate(original, result.buffer);
    if (technicalPassed) cleaned = result.buffer;
  }
  if (sha(original) !== body.source_sha256 || sha(isolated) !== body.isolated_sha256 || sha(base) !== body.edge_base_sha256)
    reject("SOURCE_INTEGRITY_FAILED", 500, "تعذر التحقق من سلامة الصور المرجعية");
  const beforeDisplay = await displayImage(base);
  const afterDisplay = cleaned ? await displayImage(cleaned) : null;
  const response = {
    success: true, api_version: API_VERSION, mode: body.mode, engine: "sharp",
    product: { id: access.product.id, name: access.product.name },
    template: { version_id: access.version.id, version_number: access.version.version_number, status: "draft" },
    source_sha256: body.source_sha256, isolated_sha256: body.isolated_sha256,
    base_stage: body.base_stage, edge_base_sha256: body.edge_base_sha256,
    before_image: beforeDisplay, after_image: afterDisplay,
    metadata: { ...report, ...SAFETY, technical_passed: technicalPassed,
      preview_available: afterDisplay !== null, before_available: beforeDisplay !== null,
      approved: false, total_request_ms: Date.now() - start },
  };
  if (Buffer.byteLength(JSON.stringify(response), "utf8") > MAX_RESPONSE_BYTES)
    reject("EDGE_RESPONSE_TOO_LARGE", 413, "حجم معاينات تصحيح الحواف أكبر من الحد المسموح");
  return json(response);
}

async function verifyColorOnly(before, after, expectedCount) {
  try {
    const decode = buffer => sharp(buffer, { limitInputPixels: 2000000, failOn: "error" }).raw().toBuffer({ resolveWithObject: true });
    const a = await decode(before), b = await decode(after);
    if (a.info.width !== b.info.width || a.info.height !== b.info.height || a.info.channels !== 4 || b.info.channels !== 4 || a.data.length !== b.data.length)
      return false;
    let count = 0, opaque = 0;
    for (let p = 0; p < a.data.length; p += 4) {
      const alpha = a.data[p + 3];
      if (alpha !== b.data[p + 3]) return false;
      if (alpha >= 250) opaque++;
      if (a.data[p] !== b.data[p] || a.data[p+1] !== b.data[p+1] || a.data[p+2] !== b.data[p+2]) {
        if (alpha < 32 || alpha > 224 || [0,1,2].some(c => b.data[p+c] > a.data[p+c] || a.data[p+c] - b.data[p+c] > 40)) return false;
        count++;
      }
    }
    return count > 0 && count === expectedCount && count <= Math.min(12000, Math.floor(opaque * 0.02));
  } catch { return false; }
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
      reject("EDGE_LAB_FORBIDDEN", 403, "مختبر الحواف متاح للسوبر أدمن في الإصدارات التجريبية فقط");
    }
    if (activeRequest) reject("EDGE_LAB_BUSY", 429, "المختبر مشغول بتجربة أخرى");
    if (process.memoryUsage().rss >= 1200 * 1024 * 1024)
      reject("EDGE_LAB_MEMORY_GUARD", 503, "تم بلوغ حد الذاكرة الاحترازي");
    activeRequest = true; ownsLock = true;
    stage = "load_product_image";
    const image = await loadTemplateProductImage(access);
    try { await inspectImage(image?.buffer); }
    catch { reject("INVALID_SOURCE_IMAGE", 400, "تعذر قراءة صورة المنتج"); }
    const original = Buffer.from(image.buffer);
    if (sha(original) !== body.source_sha256)
      reject("SOURCE_CHANGED", 409, "تغيرت صورة المنتج؛ أعد المقارنة الأساسية");
    stage = "recompute_sharp";
    const sharpResult = await processProductImage(Buffer.from(original), { removeWhiteBackground: true });
    if (sharpResult?.metadata?.processed !== true || !Buffer.isBuffer(sharpResult.buffer))
      reject("NO_SHARP_ISOLATION", 422, "لا توجد نتيجة Sharp صالحة لتحليل الفراغات");
    const isolated = sharpResult.buffer;
    if (sha(isolated) !== body.isolated_sha256)
      reject("ISOLATION_CHANGED", 409, "تغيرت نتيجة العزل؛ أعد المقارنة الأساسية");
    if (!await validateCandidate(original, isolated))
      reject("ISOLATION_REJECTED", 422, "نتيجة العزل الأساسية لم تجتز الفحص التقني");
    if (body.mode.startsWith("decontam_")) {
      stage = "edge_decontamination_lab";
      return await runDecontaminationLab(body, access, original, isolated, start);
    }
    if (body.mode.startsWith("micro_")) {
      stage = "micro_artifact_lab";
      return await runMicroLab(body, access, original, isolated, start);
    }
    stage = "inspect_edges";
    const result = await inspectPrecisionEdges(original, isolated, {
      access, mode: body.mode, confirmOpaqueProduct: body.confirm_opaque_product,
      expectedSourceSha256: body.source_sha256, expectedIsolatedSha256: body.isolated_sha256,
      selectedIds: body.selected_ids,
    });
    const report = result?.metadata;
    if (!report || report.source_sha256 !== body.source_sha256 ||
        report.isolated_sha256 !== body.isolated_sha256) {
      reject("EDGE_ANALYSIS_REJECTED", 422, "تعذر تنفيذ تحليل الحواف أو التحقق من شروط المعالجة");
    }
    let cleaned = null;
    let technicalPassed = null;
    if (body.mode === "preview" && report.processed === true && Buffer.isBuffer(result.buffer)) {
      stage = "validate_cleaned";
      technicalPassed = await validateCandidate(original, result.buffer);
      // Rejected results are never offered as a usable preview.
      if (technicalPassed) cleaned = result.buffer;
    }
    if (sha(image.buffer) !== body.source_sha256 || sha(original) !== body.source_sha256 ||
        sha(isolated) !== body.isolated_sha256) {
      reject("SOURCE_INTEGRITY_FAILED", 500, "تعذر التحقق من سلامة الصور الأصلية");
    }
    stage = "prepare_display";
    const beforeDisplay = await displayImage(isolated);
    const afterDisplay = cleaned ? await displayImage(cleaned) : null;
    const response = {
      success: true, api_version: API_VERSION, mode: body.mode, engine: "sharp",
      product: { id: access.product.id, name: access.product.name },
      template: { version_id: access.version.id, version_number: access.version.version_number, status: "draft" },
      source_sha256: body.source_sha256, isolated_sha256: body.isolated_sha256,
      before_image: beforeDisplay, after_image: afterDisplay,
      metadata: { ...report, ...SAFETY, technical_passed: technicalPassed,
        preview_available: afterDisplay !== null, before_available: beforeDisplay !== null,
        candidate_coordinates: "full_resolution_isolated_png_pixels",
        approved: false, total_request_ms: Date.now() - start },
    };
    if (Buffer.byteLength(JSON.stringify(response), "utf8") > MAX_RESPONSE_BYTES)
      reject("EDGE_RESPONSE_TOO_LARGE", 413, "حجم معاينات الحواف أكبر من الحد المسموح");
    return json(response);
  } catch (error) {
    if (error instanceof EdgeLabError || error instanceof TemplateAccessError || error instanceof TemplateStorageError) {
      return json({ success: false, code: error.code, error: error.message, stage, ...SAFETY }, error.status);
    }
    console.error("[Zahla Precision Edge Lab]", stage, "Unexpected failure");
    return json({ success: false, code: "EDGE_LAB_FAILED", error: "تعذر إكمال تجربة الحواف", stage, ...SAFETY }, 500);
  } finally { if (ownsLock) activeRequest = false; }
}

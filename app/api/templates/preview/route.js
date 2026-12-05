import { NextResponse } from "next/server";
import { randomUUID, createHash } from "node:crypto";
import { authorizeImageTemplate, TemplateAccessError } from "../../../../lib/templates/template-access";
import { loadTemplateProductImage, loadTemplateShopLogo, saveTemplatePreview, createTemplatePreviewUrl, TemplateStorageError } from "../../../../lib/templates/template-storage";
import { resolveImageTemplate } from "../../../../lib/templates/template-resolver";
import { renderTemplateImage } from "../../../../lib/templates/image-renderer";
import { processProductImage, PRODUCT_IMAGE_PROCESSOR_VERSION } from "../../../../lib/templates/product-image-processor";

import { BACKGROUND_REMOVAL_CONFIG } from "../../../../lib/templates/background-removal-config";
import { removeProductBackground, getBackgroundRemovalStatus } from "../../../../lib/templates/background-removal-engine";
import { selectValidatedProductImage } from "../../../../lib/templates/image-quality-validator";
import { enhanceProductImage, PRODUCT_ENHANCEMENT_ENGINE_VERSION } from "../../../../lib/templates/product-enhancement-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const PREVIEW_API_VERSION = "1.7.0";
const MAX_REQUEST_BYTES = 8192;
const ALLOWED_FIELDS = new Set(["product_id", "template_version_id", "customization", "unified_vision"]);
const TEXT_CUSTOMIZATIONS = new Set(["headline", "call_to_action", "primary_color", "background_color", "language"]);
const BOOLEAN_CUSTOMIZATIONS = new Set([
  "show_brand", "show_description", "show_features", "show_specifications",
  "show_manufacturer", "show_model", "show_origin", "show_size", "show_warranty",
  "show_price", "show_shop_name", "show_shop_logo", "show_phone", "show_whatsapp",
  "show_email", "show_instagram", "show_tiktok", "show_snapchat", "show_website",
  "show_address", "show_working_hours", "show_call_to_action",
]);
const ALLOWED_CUSTOMIZATIONS = new Set([...TEXT_CUSTOMIZATIONS, ...BOOLEAN_CUSTOMIZATIONS]);

function json(data, status = 200) {
  return NextResponse.json(data, { status, headers: {
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
  }});
}
function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function validateOrigin(request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}
async function readRequestBody(request) {
  const contentType = request.headers.get("content-type") || "";
  if (contentType.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new TemplateAccessError("صيغة الطلب غير مدعومة", 415, "INVALID_CONTENT_TYPE");
  }
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && Number(contentLength) > MAX_REQUEST_BYTES) {
    throw new TemplateAccessError("حجم الطلب أكبر من الحد المسموح", 413, "REQUEST_TOO_LARGE");
  }
  if (!request.body) throw new TemplateAccessError("بيانات الطلب غير موجودة", 400, "EMPTY_REQUEST");
  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw new TemplateAccessError("حجم الطلب أكبر من الحد المسموح", 413, "REQUEST_TOO_LARGE");
      }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new TemplateAccessError("بيانات JSON غير صالحة", 400, "INVALID_JSON"); }
  if (!isObject(body)) throw new TemplateAccessError("بيانات الطلب غير صالحة", 400, "INVALID_REQUEST");
  for (const key of Object.keys(body)) {
    if (!ALLOWED_FIELDS.has(key)) throw new TemplateAccessError("الطلب يحتوي على حقول غير مسموحة", 400, "UNSUPPORTED_REQUEST_FIELD");
  }
  return body;
}
// Optional admin-only experiment; requests without this field retain the legacy path.
const UNIFIED_PREVIEW_VERSION = "b11a263b-3b68-42ab-96ab-fdb865df5def";
const UNIFIED_MATERIALS = new Set(["opaque", "glass", "translucent", "unknown"]);
const SHA256 = /^[a-f0-9]{64}$/;
const imageSha = buffer => createHash("sha256").update(buffer).digest("hex");
function validateUnifiedRequest(value) {
  if (value === undefined) return null;
  if (!isObject(value) || Object.keys(value).length !== 2 ||
      !Object.keys(value).every(k => k === "material_hint" || k === "source_sha256") ||
      !UNIFIED_MATERIALS.has(value.material_hint) ||
      typeof value.source_sha256 !== "string" || !SHA256.test(value.source_sha256))
    throw new TemplateAccessError("إعدادات المعالجة الموحدة أو بصمة الصورة غير صالحة", 400, "INVALID_UNIFIED_REQUEST");
  return { materialHint: value.material_hint, sourceSha256: value.source_sha256 };
}
function validateUnifiedAccess(access) {
  const config = access?.version?.render_settings?.product_image_processing;
  if (access?.authorized !== true || access?.profile?.is_super_admin !== true ||
      access?.version?.status !== "draft" || access.version.id !== UNIFIED_PREVIEW_VERSION ||
      config?.enabled !== true || config?.remove_white_background !== true)
    throw new TemplateAccessError("المعالجة الموحدة متاحة لقالب V4 التجريبي المفعّل فقط", 403, "UNIFIED_PREVIEW_NOT_ALLOWED");
}
async function prepareUnifiedPreview(access, original, options) {
  validateUnifiedAccess(access);
  if (!isValidImageBuffer(original) || imageSha(original) !== options.sourceSha256)
    throw new TemplateAccessError("تغيرت صورة المنتج؛ أعد تحميل بيانات المنتج", 409, "UNIFIED_SOURCE_MISMATCH");
  // Do not run the legacy isolation or lighting stage again. Precision/BiRefNet
  // remains in its independent lab; no caller-supplied cleanup confirmation.
  const { prepareUnifiedVision } = await import("../../../../lib/templates/unified-vision-engine");
  const result = await prepareUnifiedVision(Buffer.from(original), {
    access, expectedSourceSha256: options.sourceSha256,
    materialHint: options.materialHint, mode: "automatic",
  });
  const m = result?.metadata;
  if (m?.reason === "resource_guard")
    throw new TemplateAccessError("المعالجة مشغولة حالياً؛ حاول مرة أخرى", 503, "UNIFIED_RESOURCE_GUARD");
  const kind = m?.output_kind;
  const isolated = kind === "isolated_candidate";
  const originalKind = kind === "original";
  const enhanced = kind === "enhanced_original";
  if (!m || !isValidImageBuffer(result?.buffer) ||
      m.source_sha256 !== options.sourceSha256 || imageSha(original) !== options.sourceSha256 ||
      m.output_sha256 !== imageSha(result.buffer) ||
      m.experimental !== true || m.preview_only !== true || m.requires_visual_review !== true ||
      m.commercial_approved !== false || m.approved !== false || m.automatic_approval !== false ||
      m.automatic_cleanup_applied !== false || m.publish_allowed !== false || m.storage_written !== false ||
      m.final_ad_created !== false || m.openai_used !== false || m.runway_used !== false ||
      m.points_charged !== 0 || m.ai_provider_cost_usd !== 0 || m.original_preserved !== true ||
      m.glass_reconstructed !== false || m.source_details_recovered !== false ||
      !(isolated || originalKind || enhanced) ||
      (isolated && (options.materialHint !== "opaque" || m.recommendation !== "review_candidate" ||
        m.technical_passed !== true || m.quality?.passed !== true || m.processed !== true ||
        m.background_removed !== true || !["sharp", "onnx_u2netp"].includes(m.processing_engine))) ||
      (!isolated && (m.recommendation !== "original_photo_layout" || m.background_removed !== false)) ||
      (originalKind && (m.processed !== false || !result.buffer.equals(original))) ||
      (enhanced && (m.processed !== true || m.source?.low_resolution !== true)))
    throw new TemplateAccessError("لم تتوفر نتيجة معالجة موحدة صالحة للمعاينة", 422, "UNIFIED_RESULT_REJECTED");
  return { buffer: result.buffer, metadata: { ...m,
    processor_version: PRODUCT_IMAGE_PROCESSOR_VERSION,
    processing_engine: m.processing_engine ?? "unified_vision",
    unified_vision_used: true, material_hint: options.materialHint,
    product_enhancement: { attempted: false, processed: false, reason: "legacy_lighting_skipped_for_unified_preview" },
  } };
}
function validateCustomization(value) {
  if (value === undefined) return {};
  if (!isObject(value)) throw new TemplateAccessError("تخصيصات القالب غير صالحة", 400, "INVALID_CUSTOMIZATION");
  const customization = {};
  for (const [key, item] of Object.entries(value)) {
    if (!ALLOWED_CUSTOMIZATIONS.has(key)) throw new TemplateAccessError("تخصيص غير مسموح", 400, "UNSUPPORTED_CUSTOMIZATION");
    if (BOOLEAN_CUSTOMIZATIONS.has(key)) {
      if (typeof item !== "boolean") throw new TemplateAccessError("إعداد ظهور البيانات غير صالح", 400, "INVALID_VISIBILITY_SETTING");
      customization[key] = item;
      continue;
    }
    if (!TEXT_CUSTOMIZATIONS.has(key) || typeof item !== "string") throw new TemplateAccessError("قيمة التخصيص غير صالحة", 400, "INVALID_CUSTOMIZATION_VALUE");
    if (Array.from(item).length > 160) throw new TemplateAccessError("قيمة التخصيص طويلة جدًا", 400, "CUSTOMIZATION_TOO_LONG");
    if (["primary_color", "background_color"].includes(key) && !/^#[0-9a-fA-F]{6}$/.test(item)) throw new TemplateAccessError("لون التخصيص غير صالح", 400, "INVALID_CUSTOMIZATION_COLOR");
    if (key === "language" && !["ar", "en"].includes(item)) throw new TemplateAccessError("لغة القالب غير مدعومة", 400, "INVALID_LANGUAGE");
    if (key === "call_to_action" && Array.from(item).length > 80) throw new TemplateAccessError("نص الدعوة للإجراء طويل جدًا", 400, "INVALID_CALL_TO_ACTION");
    customization[key] = item;
  }
  return customization;
}
function validateTemplateCustomization(version, customization) {
  const schema = version.customization_schema ?? {};
  if (!isObject(schema)) throw new TemplateAccessError("إعدادات تخصيص القالب غير صالحة", 409, "INVALID_TEMPLATE_SCHEMA");
  for (const key of Object.keys(customization)) {
    if (!Object.prototype.hasOwnProperty.call(schema, key) || schema[key] !== true) throw new TemplateAccessError("هذا الخيار غير متاح في القالب المحدد", 400, "CUSTOMIZATION_NOT_ALLOWED");
  }
}
async function cleanupPreview(access, savedPreview) {
  if (!access?.admin || savedPreview?.storage_bucket !== "template-previews" || !savedPreview?.storage_path) return;
  try {
    const { error } = await access.admin.storage.from("template-previews").remove([savedPreview.storage_path]);
    if (error) console.error("[Template Preview]", "Cleanup failed", error.code || "STORAGE_ERROR");
  } catch { console.error("[Template Preview]", "Cleanup failed"); }
}

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const PROCESSING_TEST_VERSION = "9ebac401-79af-4a8c-aa3c-d367689662a9";
// Explicit allowlist of authorized experimental draft versions only.
const ADVANCED_PROCESSING_TEST_VERSIONS = new Set([
  "2fbff819-7ae3-470f-bdd7-a56e7f12ab90", // Modern Premium V3
  "b11a263b-3b68-42ab-96ab-fdb865df5def", // Professional Studio V4
]);
const ADVANCED_PROCESSING_REASONS = new Set(["non_white_corners", "foreground_touches_border"]);
function isValidImageBuffer(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length > 0 && buffer.length <= MAX_IMAGE_BYTES;
}
function originalImageFallback(buffer, reason, extra = {}) {
  return { buffer, metadata: { processor_version: PRODUCT_IMAGE_PROCESSOR_VERSION,
    ...extra, processed: false, reason, original_preserved: true,
    openai_used: false, runway_used: false, points_charged: 0,
    ai_provider_cost_usd: 0, final_ad_created: false } };
}
function canUseAdvancedProcessing(access) {
  const c = BACKGROUND_REMOVAL_CONFIG;
  return c.enabled === true && c.experimental === true && c.adminOnly === true &&
    c.commercialApproved === false && c.safety.allowPublishedTemplates === false &&
    c.safety.allowExternalImageUpload === false && c.safety.allowOpenAI === false &&
    c.safety.allowRunway === false && c.safety.allowPointsCharge === false &&
    c.safety.allowFinalAdCreation === false && access?.authorized === true &&
    access?.profile?.is_super_admin === true && access?.version?.status === "draft" &&
    ADVANCED_PROCESSING_TEST_VERSIONS.has(access?.version?.id);
}
async function prepareAdvancedProductImage(access, originalBuffer, basicMetadata) {
  const startedAt = Date.now();
  const engineStatus = getBackgroundRemovalStatus();
  if (!canUseAdvancedProcessing(access)) return originalImageFallback(originalBuffer,
    basicMetadata?.reason || "advanced_processing_not_enabled", { ...basicMetadata,
      advanced_processing: { attempted: false, enabled: engineStatus.enabled,
        reason: "advanced_processing_not_authorized_or_disabled", engine_version: engineStatus.engine_version } });
  try {
    const advancedResult = await removeProductBackground(originalBuffer, {
      experimental: true, isSuperAdmin: access.profile.is_super_admin === true, templateStatus: access.version.status });
    const advancedMetadata = advancedResult?.metadata ?? {};
    if (advancedMetadata.processed !== true || !isValidImageBuffer(advancedResult?.buffer)) {
      return originalImageFallback(originalBuffer, "advanced_processing_fallback", {
        basic_processing: basicMetadata, advanced_processing: { ...advancedMetadata, attempted: true,
          fallback_used: true, processing_ms: Date.now() - startedAt } });
    }
    const validated = await selectValidatedProductImage({ originalBuffer, processedBuffer: advancedResult.buffer });
    if (validated?.metadata?.processed !== true || validated?.metadata?.quality?.passed !== true || !isValidImageBuffer(validated?.buffer)) {
      return originalImageFallback(originalBuffer, "advanced_quality_validation_rejected", {
        basic_processing: basicMetadata, advanced_processing: { ...advancedMetadata, attempted: true,
          fallback_used: true, quality: validated?.metadata?.quality ?? null, processing_ms: Date.now() - startedAt } });
    }
    return { buffer: validated.buffer, metadata: {
      processor_version: PRODUCT_IMAGE_PROCESSOR_VERSION, processed: true, reason: "advanced_background_removed",
      processing_engine: "onnx_u2netp", original_preserved: true, requires_visual_review: true,
      basic_processing: basicMetadata, advanced_processing: { ...advancedMetadata, attempted: true,
        fallback_used: false, quality: validated.metadata.quality, processing_ms: Date.now() - startedAt },
      experimental: true, commercial_approved: false, openai_used: false, runway_used: false,
      points_charged: 0, ai_provider_cost_usd: 0, final_ad_created: false } };
  } catch {
    console.warn("[Template Preview]", "Advanced processing failed; using original");
    return originalImageFallback(originalBuffer, "advanced_processing_failed", {
      basic_processing: basicMetadata, advanced_processing: { attempted: true, fallback_used: true,
        engine_version: engineStatus.engine_version, processing_ms: Date.now() - startedAt } });
  }
}
async function prepareProductImage(access, buffer) {
  if (access?.authorized !== true || access?.profile?.is_super_admin !== true || access?.version?.status !== "draft")
    return originalImageFallback(buffer, "not_enabled_for_template");
  const settings = access.version.render_settings ?? {};
  if (!isObject(settings)) return originalImageFallback(buffer, "invalid_processing_settings");
  const hasSetting = Object.prototype.hasOwnProperty.call(settings, "product_image_processing");
  const config = settings.product_image_processing;
  let enabled = false;
  if (hasSetting) {
    if (!isObject(config) || typeof config.enabled !== "boolean" || typeof config.remove_white_background !== "boolean")
      return originalImageFallback(buffer, "invalid_processing_settings");
    enabled = config.enabled && config.remove_white_background;
  } else { enabled = access.version.id === PROCESSING_TEST_VERSION; }
  if (!enabled) return originalImageFallback(buffer, "not_enabled_for_template");
  let basicResult;
  try {
    basicResult = await processProductImage(buffer, { removeWhiteBackground: true });
    if (!isValidImageBuffer(basicResult?.buffer)) return originalImageFallback(buffer, "invalid_processed_image");
  } catch {
    console.warn("[Template Preview]", "Product image processing failed; using original");
    return originalImageFallback(buffer, "processing_failed");
  }
  const basicMetadata = basicResult.metadata ?? {};
  if (basicMetadata.processed === true) return basicResult;
  if (!ADVANCED_PROCESSING_REASONS.has(basicMetadata.reason)) return basicResult;
  if (!ADVANCED_PROCESSING_TEST_VERSIONS.has(access.version.id)) return basicResult;
  return prepareAdvancedProductImage(access, buffer, basicMetadata);
}

// Experimental lighting enhancement, restricted to allowlisted V3/V4 drafts.
// Preserve the already processed image if enhancement or validation fails.
async function prepareEnhancedProductImage(access, prepared) {
  const report = (metadata, buffer = prepared.buffer) => ({ buffer, metadata: {
    ...prepared.metadata, product_enhancement: {
      engine_version: PRODUCT_ENHANCEMENT_ENGINE_VERSION, processed: false,
      experimental: true, commercial_approved: false, ...metadata,
      original_preserved: true, openai_used: false, runway_used: false,
      points_charged: 0, ai_provider_cost_usd: 0, final_ad_created: false } } });
  if (!canUseAdvancedProcessing(access) || prepared?.metadata?.processed !== true || !isValidImageBuffer(prepared?.buffer))
    return report({ attempted: false, reason: "enhancement_not_enabled_or_no_isolated_product" });
  try {
    const result = await enhanceProductImage(prepared.buffer, {
      enabled: true, experimental: true, isSuperAdmin: access.profile.is_super_admin === true,
      templateStatus: access.version.status });
    if (result?.metadata?.processed !== true || !isValidImageBuffer(result?.buffer))
      return report({ ...result?.metadata, attempted: true, processed: false });
    const validated = await selectValidatedProductImage({ originalBuffer: prepared.buffer, processedBuffer: result.buffer });
    if (validated?.metadata?.processed !== true || validated?.metadata?.quality?.passed !== true || !isValidImageBuffer(validated?.buffer))
      return report({ ...result.metadata, attempted: true, processed: false, reason: "enhancement_quality_rejected",
        fallback_used: true, quality: validated?.metadata?.quality ?? null });
    return report({ ...result.metadata, attempted: true, processed: true, fallback_used: false,
      quality: validated.metadata.quality }, validated.buffer);
  } catch {
    console.warn("[Template Preview]", "Product enhancement failed; using prepared image");
    return report({ attempted: true, reason: "enhancement_failed", fallback_used: true });
  }
}

export async function POST(request) {
  const startedAt = Date.now();
  let access = null;
  let savedPreview = null;
  let stage = "request_validation";
  try {
    if (!validateOrigin(request)) return json({ success: false, code: "INVALID_ORIGIN", error: "مصدر الطلب غير مصرح به" }, 403);
    const body = await readRequestBody(request);
    const customization = validateCustomization(body.customization);
    const unifiedOptions = validateUnifiedRequest(body.unified_vision);
    stage = "authorize_template";
    access = await authorizeImageTemplate({ productId: body.product_id, templateVersionId: body.template_version_id, allowDraftPreview: true });
    if (access.authorized !== true || access.profile?.is_super_admin !== true) return json({ success: false, code: "ADMIN_PREVIEW_REQUIRED", error: "المعاينة التجريبية متاحة للإدارة فقط" }, 403);
    stage = "validate_customization";
    validateTemplateCustomization(access.version, customization);
    if (unifiedOptions) validateUnifiedAccess(access);
    stage = "load_product_image";
    const productImage = await loadTemplateProductImage(access);
    stage = "process_product_image";
    let preparedImage;
    if (unifiedOptions) {
      stage = "unified_vision_preview";
      preparedImage = await prepareUnifiedPreview(access, productImage.buffer, unifiedOptions);
    } else {
      const isolatedImage = await prepareProductImage(access, productImage.buffer);
      stage = "enhance_product_image";
      preparedImage = await prepareEnhancedProductImage(access, isolatedImage);
    }
    stage = "load_shop_logo";
    const showShopLogo = customization.show_shop_logo ?? access.version.default_values?.show_shop_logo ?? true;
    const shopLogo = showShopLogo === false ? null : await loadTemplateShopLogo(access);
    stage = "resolve_template";
    const resolved = resolveImageTemplate({ template: access.template, version: access.version, product: access.product, shop: access.shop, customization, productImageBuffer: preparedImage.buffer, shopLogoBuffer: shopLogo?.buffer ?? null });
    stage = "render_image";
    const rendered = await renderTemplateImage({ ...resolved.renderOptions, outputFormat: "png" });
    if (!Buffer.isBuffer(rendered.buffer) || rendered.buffer.length === 0) throw new Error("EMPTY_RENDER_RESULT");
    const renderId = randomUUID();
    stage = "save_preview";
    savedPreview = await saveTemplatePreview({ access, renderId, buffer: rendered.buffer });
    stage = "create_preview_url";
    const previewUrl = await createTemplatePreviewUrl({ access, renderId });
    const renderedTextSources = Array.isArray(resolved.metadata.rendered_text_sources) ? resolved.metadata.rendered_text_sources : [];
    const contactSources = ["shop_phone", "shop_whatsapp", "shop_email", "shop_instagram", "shop_tiktok", "shop_snapchat", "shop_website", "shop_address", "shop_emirate", "shop_country", "shop_working_hours", "contact_display"];
    const contactDataRendered = renderedTextSources.some(source => contactSources.includes(source));
    return json({
      success: true, api_version: PREVIEW_API_VERSION, preview_id: renderId,
      preview_url: previewUrl.signed_url, expires_in: previewUrl.expires_in,
      template: { id: access.template.id, name: access.template.name_ar, version_id: access.version.id, version_number: access.version.version_number, status: access.version.status, format: access.template.format },
      product: { id: access.product.id, name: access.product.name },
      shop: { id: access.shop.id, name: access.shop.name },
      image: { width: rendered.metadata.width, height: rendered.metadata.height, mime_type: rendered.metadata.mime_type, file_size_bytes: rendered.metadata.file_size_bytes },
      metadata: {
        renderer: rendered.metadata.renderer,
        renderer_version: rendered.metadata.renderer_version,
        text_renderer_version: rendered.metadata.text_renderer_version,
        resolver_version: resolved.metadata.resolver_version,
        layers_count: rendered.metadata.layers_count,
        layer_statistics: rendered.metadata.layer_statistics,
        text_layers: rendered.metadata.text_layers,
        skipped_layers: resolved.metadata.skipped_layers,
        rendered_text_sources: renderedTextSources,
        shop_data_available: Boolean(access.shop.id),
        shop_logo_available: Boolean(shopLogo?.buffer),
        contact_data_rendered: contactDataRendered,
        product_image_processing: preparedImage.metadata,
        unified_vision_used: Boolean(unifiedOptions),
        ...(unifiedOptions ? { unified_vision: {
          experimental: true, commercial_approved: false, approved: false,
          requires_visual_review: true, publish_allowed: false,
          source_sha256: preparedImage.metadata.source_sha256,
          output_sha256: preparedImage.metadata.output_sha256,
          output_kind: preparedImage.metadata.output_kind,
          recommendation: preparedImage.metadata.recommendation,
          // This route stores only the existing private advertisement preview,
          // never a reusable or approved cutout asset.
          private_ad_preview_saved: true, reusable_product_asset_saved: false,
        } } : {}),
        background_removal_engine: getBackgroundRemovalStatus(),
        processing_time_ms: Date.now() - startedAt,
        generation_mode: "template", render_purpose: "preview",
        draft_preview: access.metadata.draft_preview,
        private_storage: true,
        responsibility_required: access.responsibility.required,
        responsibility_accepted: access.responsibility.accepted,
        openai_used: false, runway_used: false, points_charged: 0,
        ai_provider_cost_usd: 0, final_ad_created: false,
      },
    });
  } catch (error) {
    if (savedPreview) await cleanupPreview(access, savedPreview);
    if (error instanceof TemplateAccessError || error instanceof TemplateStorageError) return json({ success: false, code: error.code, error: error.message, stage, points_charged: 0 }, error.status);
    console.error("[Template Preview]", stage, error?.message || "Unexpected preview error");
    return json({ success: false, code: "PREVIEW_GENERATION_FAILED", error: "تعذر إنتاج معاينة الإعلان", stage, points_charged: 0 }, 500);
  }
}

import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { authorizeImageTemplate, TemplateAccessError } from "../../../../lib/templates/template-access";
import { loadTemplateProductImage, loadTemplateShopLogo, saveTemplatePreview, createTemplatePreviewUrl, TemplateStorageError } from "../../../../lib/templates/template-storage";
import { resolveImageTemplate } from "../../../../lib/templates/template-resolver";
import { renderTemplateImage } from "../../../../lib/templates/image-renderer";
import { processProductImage, PRODUCT_IMAGE_PROCESSOR_VERSION } from "../../../../lib/templates/product-image-processor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const PREVIEW_API_VERSION = "1.3.0";
const MAX_REQUEST_BYTES = 8192;
const ALLOWED_FIELDS = new Set(["product_id", "template_version_id", "customization"]);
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

// Preserve the existing V2 experiment when no explicit setting is present.
const PROCESSING_TEST_VERSION = "9ebac401-79af-4a8c-aa3c-d367689662a9";
async function prepareProductImage(access, buffer) {
  const fallback = (reason) => ({ buffer, metadata: {
    processor_version: PRODUCT_IMAGE_PROCESSOR_VERSION,
    processed: false, reason, original_preserved: true,
    openai_used: false, runway_used: false,
  }});
  // Processing is still restricted to authorized Super Admin draft previews.
  if (access.version.status !== "draft") return fallback("not_enabled_for_template");
  const settings = access.version.render_settings ?? {};
  if (!isObject(settings)) return fallback("invalid_processing_settings");
  const hasSetting = Object.prototype.hasOwnProperty.call(settings, "product_image_processing");
  const config = settings.product_image_processing;
  let enabled = false;
  if (hasSetting) {
    if (!isObject(config) || typeof config.enabled !== "boolean" || typeof config.remove_white_background !== "boolean") {
      return fallback("invalid_processing_settings");
    }
    enabled = config.enabled && config.remove_white_background;
  } else {
    enabled = access.version.id === PROCESSING_TEST_VERSION;
  }
  if (!enabled) return fallback("not_enabled_for_template");
  try {
    const result = await processProductImage(buffer, { removeWhiteBackground: true });
    if (!Buffer.isBuffer(result?.buffer) || !result.buffer.length || result.buffer.length > 20 * 1024 * 1024) return fallback("invalid_processed_image");
    return result;
  } catch {
    console.warn("[Template Preview] Product image processing failed; using original");
    return fallback("processing_failed");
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
    stage = "authorize_template";
    access = await authorizeImageTemplate({ productId: body.product_id, templateVersionId: body.template_version_id, allowDraftPreview: true });
    if (access.authorized !== true || access.profile?.is_super_admin !== true) return json({ success: false, code: "ADMIN_PREVIEW_REQUIRED", error: "المعاينة التجريبية متاحة للإدارة فقط" }, 403);
    stage = "validate_customization";
    validateTemplateCustomization(access.version, customization);
    stage = "load_product_image";
    const productImage = await loadTemplateProductImage(access);
    stage = "process_product_image";
    const preparedImage = await prepareProductImage(access, productImage.buffer);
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

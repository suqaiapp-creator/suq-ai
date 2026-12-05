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

import { stageUnifiedProductAsset, ProductAssetStorageError } from "../../../../lib/templates/product-asset-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const PREVIEW_API_VERSION = "1.7.0";
const PRODUCT_ASSET_API_VERSION = "1.0.0";
// Automatic micro cleanup preview integration v1.0.0 (opt-in only).
const MAX_REQUEST_BYTES = 8192;
const ALLOWED_FIELDS = new Set(["product_id", "template_version_id", "customization", "unified_vision", "stage_product_asset"]);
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
  if (!isObject(value) || !Object.keys(value).every(k =>
      ["material_hint", "source_sha256", "automatic_micro_cleanup_preview"].includes(k)) ||
      (Object.hasOwn(value, "automatic_micro_cleanup_preview") &&
        (value.automatic_micro_cleanup_preview !== true || value.material_hint !== "opaque")) ||
      !UNIFIED_MATERIALS.has(value.material_hint) ||
      typeof value.source_sha256 !== "string" || !SHA256.test(value.source_sha256))
    throw new TemplateAccessError("إعدادات المعالجة الموحدة أو بصمة الصورة غير صالحة", 400, "INVALID_UNIFIED_REQUEST");
  return { materialHint: value.material_hint, sourceSha256: value.source_sha256,
    automaticMicroCleanupPreview: value.automatic_micro_cleanup_preview === true };
}
// Explicit second request for a previously displayed candidate. The server
// regenerates and checks its hash; never accept browser-supplied image bytes.
function validateAssetStageRequest(value, unifiedOptions, customization) {
  if (value === undefined) return null;
  if (!isObject(value) || Object.keys(value).length !== 1 ||
      typeof value.expected_output_sha256 !== "string" ||
      !SHA256.test(value.expected_output_sha256) ||
      !unifiedOptions || unifiedOptions.materialHint !== "opaque" ||
      unifiedOptions.automaticMicroCleanupPreview === true ||
      Object.keys(customization).length !== 0) {
    throw new TemplateAccessError("طلب حفظ الصورة المعالجة غير صالح", 400, "INVALID_ASSET_STAGE_REQUEST");
  }
  return { expectedOutputSha256: value.expected_output_sha256 };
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
    enableAutomaticMicroCleanupPreview: options.automaticMicroCleanupPreview === true,
  });
  const m = result?.metadata;
  if (m?.reason === "resource_guard")
    throw new TemplateAccessError("المعالجة مشغولة حالياً؛ حاول مرة أخرى", 503, "UNIFIED_RESOURCE_GUARD");
  const kind = m?.output_kind;
  const isolated = kind === "isolated_candidate";
  const originalKind = kind === "original";
  const enhanced = kind === "enhanced_original";
  // The experimental response cannot be passed to the existing asset staging
  // contract, even when the cleaner made no changes. Keep legacy validation.
  const cleanupExperiment = options.automaticMicroCleanupPreview === true;
  const cleanupContractValid = cleanupExperiment
    ? m?.engine_version === "1.2.0" && m?.automatic_micro_cleanup_experiment === true &&
      typeof m?.automatic_cleanup_applied === "boolean" &&
      (m.automatic_cleanup_applied === false ||
        (isolated && options.materialHint === "opaque" && m.processing_engine === "sharp" &&
          Array.isArray(m.warnings) && m.warnings.includes("AUTOMATIC_MICRO_CLEANUP_EXPERIMENTAL_REVIEW") &&
          Array.isArray(m.steps) && m.steps.some(step =>
            step?.engine === "automatic_micro_cleanup_validation" && step.reason === "accepted_preview_only" &&
            step.output_sha256 === m.output_sha256 && Number.isSafeInteger(step.removed_pixels) &&
            step.removed_pixels > 0 && step.removed_pixels <= 128 && step.visual_quality_proven === false)))
    : m?.automatic_cleanup_applied === false && m?.automatic_micro_cleanup_experiment !== true;
  if (!m || !isValidImageBuffer(result?.buffer) ||
      m.source_sha256 !== options.sourceSha256 || imageSha(original) !== options.sourceSha256 ||
      m.output_sha256 !== imageSha(result.buffer) ||
      m.experimental !== true || m.preview_only !== true || m.requires_visual_review !== true ||
      m.commercial_approved !== false || m.approved !== false || m.automatic_approval !== false ||
      !cleanupContractValid || m.publish_allowed !== false || m.storage_written !== false ||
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
// Creative Director PRO v1.1.0 — Visual Effects PRO, in-memory draft experiment.
// Keep the API response contract at 1.7.0 for the deployed Vision Lab v1.8.0.
const CREATIVE_DIRECTOR_VERSION = "1.1.0";
const CREATIVE_PROFILES = Object.freeze({
  tech:    { bg:"#0B192C", accent:"#75E4F5", ink:"#F3F9FF", muted:"#C0D5E8", light:"#D4F6FF", composition:"hero" },
  luxury:  { bg:"#F3E9DA", accent:"#704B29", ink:"#30241D", muted:"#665346", light:"#FFFFFF", composition:"editorial" },
  beauty:  { bg:"#F5E9ED", accent:"#793D58", ink:"#3D2532", muted:"#6C485A", light:"#FFFFFF", composition:"editorial" },
  food:    { bg:"#351B13", accent:"#FFD18B", ink:"#FFF3E4", muted:"#EFD1B9", light:"#F3AB66", composition:"hero" },
  fashion: { bg:"#E9E8E4", accent:"#304842", ink:"#172D28", muted:"#485E58", light:"#FFFFFF", composition:"hero" },
  general: { bg:"#EAF0F1", accent:"#244A56", ink:"#1C363D", muted:"#435C65", light:"#FFFFFF", composition:"hero" },
});
function creativeCategory(value) {
  if (typeof value !== "string") return null;
  const s = value.slice(0,500).normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآ]/g,"ا").toLowerCase();
  const rules = [
    ["tech", /الكتروني|تقني|سماعات|سماعة|هواتف|هاتف|جوال|كمبيوتر|حاسوب|\b(?:electronics?|tech|earbuds?|headphones?|phones?|smartphones?|laptops?|computers?)\b/u],
    ["luxury", /عطر|عطور|بخور|مجوهر|ساعات|ساعة|\b(?:perfumes?|fragrances?|oud|jewel(?:ry|lery)|watches|luxury)\b/u],
    ["beauty", /تجميل|عناية|مكياج|مستحضرات|\b(?:beauty|skincare|cosmetics?|makeup)\b/u],
    ["food", /اغذي|اطعمة|طعام|مطاعم|مطعم|مشروبات|حلويات|قهوة|\b(?:food|restaurants?|beverages?|coffee|desserts?)\b/u],
    ["fashion", /ازياء|ملابس|احذية|حذاء|شنط|حقائب|\b(?:fashion|clothing|apparel|shoes|sneakers?|handbags?)\b/u],
  ];
  const matches = rules.filter(([, pattern]) => pattern.test(s));
  return matches.length === 1 ? matches[0][0] : null;
}
function prepareCreativeVersion(access, customization, imageMetadata) {
  const v = access.version;
  // An explicitly chosen palette retains the database layout; do not silently override it.
  if (v.id !== UNIFIED_PREVIEW_VERSION || v.status !== "draft" || v.width !== 1080 || v.height !== 1080 || access.template.format !== "1:1" ||
      Object.hasOwn(customization,"primary_color") || Object.hasOwn(customization,"background_color")) {
    return { version:v, metadata:{version:CREATIVE_DIRECTOR_VERSION, applied:false, reason:"existing_layout_preserved"} };
  }
  const category = creativeCategory(access.product.category);
  const nameCategory = category ? null : creativeCategory(access.product.name);
  const style = category ?? nameCategory ?? "general";
  const p = CREATIVE_PROFILES[style];
  const isolated = imageMetadata.output_kind === "isolated_candidate";
  const composition = isolated ? p.composition : "photo_editorial";
  const language = customization.language ?? v.default_values?.language ?? "ar";
  const align = language === "en" ? "left" : "right";
  const layers = [];
  const layer = (key,type,left,top,width,height,extra={}) => layers.push({key,type,left,top,width,height,...extra});
  const rect = (key,x,y,w,h,color,extra={}) => layer(key,"rectangle",x,y,w,h,{color,color_source:"fixed",...extra});
  const text = (key,source,x,y,w,h,size,color,extra={}) => layer(key,"text",x,y,w,h,{source,fontSize:size,fontWeight:"normal",align,color,color_source:"fixed",auto_contrast:true,contrast_background:"background",...extra});
  const photo = (x,y,w,h) => layer("product_image","image",x,y,w,h,{source:"product_image",fit:"contain",required:true});
  const price = (x,y,w,h) => {
    rect("price_panel",x,y,w,h,p.accent,{radius:22,visible_when:"price_display"});
    text("price","price_display",x+12,y+8,w-24,h-16,48,"#FFFFFF",{fontWeight:"bold",align:"centre",contrast_background:p.accent});
  };
  // Each glow is centred and fades to zero before the rectangular layer boundary.
  // Keep all lighting behind the product, outside the text and logo zones.
  const glow = (key,x,y,w,h,color,strength) => layer(key,"studio_light",x,y,w,h,{color,color_source:"fixed",studio:{strength,cx:0.5,cy:0.5,radius:0.48}});
  const orbit = (key,x,y,w,h,opacity,strokeWidth) => layer(key,"ellipse",x,y,w,h,{color:p.accent,color_source:"fixed",strokeColor:p.accent,strokeWidth,gradient:{type:"radial",stops:[{offset:0,color:p.accent,opacity:0},{offset:1,color:p.accent,opacity:0}]},opacity});
  layer("shop_logo","image",48,24,180,104,{source:"shop_logo",fit:"contain",required:false});
  text("shop_name","shop_name",244,37,788,72,39,p.ink,{align:"right",fontWeight:"bold"});
  rect("header_rule",48,128,984,3,p.accent,{opacity:0.6});
  if (composition === "hero") {
    text("brand","product_brand",48,144,984,42,32,p.muted);
    text("name","product_name",48,187,984,90,82,p.ink,{fontWeight:"bold",required:true});
    // Two bounded light fields form a broad atmospheric glow and a tighter focal light.
    glow("product_glow",20,277,1040,570,p.accent,style==="tech"?0.30:0.17);
    glow("product_focus",170,282,740,555,p.light,style==="tech"?0.44:0.32);
    if(style==="tech") {
      orbit("product_ring",118,308,844,515,0.26,2);
      orbit("product_orbit_inner",183,337,714,455,0.14,1.5);
    }
    // Decorative ambient shadow, not a reconstructed physical reflection.
    layer("product_ambient_shadow","contact_shadow",208,756,664,96,{color:"#000000",color_source:"fixed",studio:{ambientOpacity:0.20,contactOpacity:0.24,spread:0.95,contactWidth:0.62,contactHeight:0.36}});
    photo(75,270,930,584);
    text("headline","headline",48,858,640,44,35,p.ink,{fontWeight:"bold"});
    text("feature","feature_1",48,903,640,44,29,p.muted);
    text("description","product_description",48,948,640,40,25,p.muted);
    price(710,864,322,86);
    text("cta","call_to_action",710,952,322,36,26,p.ink,{fontWeight:"bold",align:"centre"});
  } else {
    if (isolated) {
      glow("product_glow",18,156,602,744,p.accent,0.13);
      glow("product_focus",38,174,562,700,p.light,0.52);
      layer("product_ambient_shadow","contact_shadow",86,798,456,84,{color:"#000000",color_source:"fixed",studio:{ambientOpacity:0.13,contactOpacity:0.15,spread:0.90}});
      photo(38,159,584,728);
    } else {
      // No pretend cutout, shadows or color changes on a glass/low-quality original.
      rect("original_photo_stage",48,171,554,715,"#FFFFFF",{radius:28});
      photo(66,189,518,679);
    }
    rect("accent_rule",642,180,120,6,p.accent,{radius:3});
    text("brand","product_brand",642,200,390,54,35,p.muted);
    text("name","product_name",642,260,390,160,67,p.ink,{fontWeight:"bold",required:true});
    text("headline","headline",642,430,390,112,36,p.ink,{fontWeight:"bold"});
    text("feature","feature_1",642,549,390,84,31,p.muted);
    text("description","product_description",642,638,390,91,26,p.muted);
    price(642,746,390,110);
    text("cta","call_to_action",642,864,390,60,31,p.ink,{fontWeight:"bold"});
  }
  // Contact opt-in and visibility continue to be enforced by the existing resolver.
  rect("footer_rule",48,991,984,2,p.accent,{visible_when:"contact_display",opacity:0.5});
  text("contact","contact_display",48,1000,984,57,27,p.ink,{align:"centre"});
  return {
    version:{...v, elements:layers, layout_config:{...v.layout_config,background_color:p.bg}, default_values:{...v.default_values,background_color:p.bg,primary_color:p.accent}},
    metadata:{version:CREATIVE_DIRECTOR_VERSION,applied:true,style,composition,classification_source:category?"product_category":nameCategory?"product_name":"general_fallback",original_photo_layout:!isolated,layer_count:layers.length,visual_effects_version:"1.0.0",seamless_glow:isolated,product_relighting_applied:false,physical_reflection_generated:false,experimental:true,commercial_approved:false,requires_visual_review:true,generated_claims:false,database_updated:false},
  };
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
    const assetStage = validateAssetStageRequest(body.stage_product_asset, unifiedOptions, customization);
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
    if (assetStage) {
      stage = "verify_product_asset_candidate";
      if (unifiedOptions.automaticMicroCleanupPreview ||
          preparedImage.metadata.automatic_micro_cleanup_experiment === true ||
          preparedImage.metadata.automatic_cleanup_applied !== false) {
        throw new TemplateAccessError("لا يمكن حفظ نتيجة التنظيف التجريبي", 403, "EXPERIMENTAL_ASSET_STAGE_FORBIDDEN");
      }
      if (preparedImage.metadata.output_kind !== "isolated_candidate" ||
          preparedImage.metadata.output_sha256 !== assetStage.expectedOutputSha256 ||
          imageSha(preparedImage.buffer) !== assetStage.expectedOutputSha256) {
        throw new TemplateAccessError("تغيرت نتيجة العزل أو لم تعد صالحة للحفظ؛ أعد المعاينة", 409, "ASSET_CANDIDATE_CHANGED");
      }
      stage = "stage_product_asset";
      const asset = await stageUnifiedProductAsset({
        access, originalBuffer: productImage.buffer,
        result: preparedImage, materialHint: unifiedOptions.materialHint,
      });
      // This response is intentionally distinct from a normal ad preview.
      // Pending/rejected/revoked records are never promoted by this operation.
      return json({
        success: true, api_version: PREVIEW_API_VERSION,
        asset_api_version: PRODUCT_ASSET_API_VERSION,
        action: "stage_product_asset",
        product: { id: access.product.id },
        template: { version_id: access.version.id, status: access.version.status },
        asset,
        experimental: true, commercial_approved: false,
        final_ad_created: false, publish_allowed: false,
        openai_used: false, runway_used: false,
        points_charged: 0, ai_provider_cost_usd: 0,
        total_request_ms: Date.now() - startedAt,
      });
    }
    stage = "load_shop_logo";
    const showShopLogo = customization.show_shop_logo ?? access.version.default_values?.show_shop_logo ?? true;
    const shopLogo = showShopLogo === false ? null : await loadTemplateShopLogo(access);
    stage = "resolve_template";
    const creative = unifiedOptions ? prepareCreativeVersion(access, customization, preparedImage.metadata) : null;
    const resolved = resolveImageTemplate({ template: access.template, version: creative?.version ?? access.version, product: access.product, shop: access.shop, customization, productImageBuffer: preparedImage.buffer, shopLogoBuffer: shopLogo?.buffer ?? null });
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
        ...(creative ? { creative_director: creative.metadata } : {}),
        ...(unifiedOptions ? { unified_vision: {
          experimental: true, commercial_approved: false, approved: false,
          requires_visual_review: true, publish_allowed: false,
          source_sha256: preparedImage.metadata.source_sha256,
          output_sha256: preparedImage.metadata.output_sha256,
          output_kind: preparedImage.metadata.output_kind,
          recommendation: preparedImage.metadata.recommendation,
          ...(unifiedOptions.automaticMicroCleanupPreview ? {
            automatic_micro_cleanup_experiment: true,
            automatic_cleanup_applied: preparedImage.metadata.automatic_cleanup_applied,
            asset_staging_allowed: false,
          } : {}),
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
    if (error instanceof ProductAssetStorageError) {
      return json({ success: false, code: error.code, error: "تعذر حفظ الصورة المعالجة بأمان", stage, points_charged: 0 }, error.status);
    }
    if (error instanceof TemplateAccessError || error instanceof TemplateStorageError) return json({ success: false, code: error.code, error: error.message, stage, points_charged: 0 }, error.status);
    console.error("[Template Preview]", stage, error?.message || "Unexpected preview error");
    return json({ success: false, code: "PREVIEW_GENERATION_FAILED", error: "تعذر إنتاج معاينة الإعلان", stage, points_charged: 0 }, 500);
  }
}

import "server-only";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { authorizeImageTemplate } from "./template-access";
import { loadTemplateProductImage } from "./template-storage";

export const PRODUCT_ASSET_STORAGE_VERSION = "1.1.0";
const BUCKET = "zahla-product-assets";
const TABLE = "zahla_product_assets";
const DRAFT_ID = "b11a263b-3b68-42ab-96ab-fdb865df5def";
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_PIXELS = 8294400;
const HASH = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const VERSION = /^[a-zA-Z0-9._-]{1,64}$/;
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const validBytes = b => Buffer.isBuffer(b) && b.length > 0 && b.length <= MAX_BYTES;

export class ProductAssetStorageError extends Error {
  constructor(code, status = 422) {
    super(code);
    this.name = "ProductAssetStorageError";
    this.code = code;
    this.status = status;
  }
}
function fail(code, status) { throw new ProductAssetStorageError(code, status); }

function validateAccess(a) {
  if (a?.authorized !== true || a?.profile?.is_super_admin !== true ||
      a?.profile?.account_status !== "active" || a?.shop?.status !== "active" ||
      !UUID.test(a?.user?.id ?? "") || !UUID.test(a?.product?.id ?? "") ||
      !UUID.test(a?.shop?.id ?? "") || a.shop.owner_id !== a.user.id ||
      a.product.shop_id !== a.shop.id || a?.version?.id !== DRAFT_ID ||
      a.version.status !== "draft" || !a.admin ||
      a.metadata?.product_safety_verified !== true ||
      a.metadata?.ownership_verified !== true ||
      (a.responsibility?.required !== false && a.responsibility?.accepted !== true)) {
    fail("ASSET_ACCESS_DENIED", 403);
  }
  const config = a.version.render_settings?.product_image_processing;
  if (config?.enabled !== true || config?.remove_white_background !== true)
    fail("ASSET_PROCESSING_DISABLED", 403);
}

function validateCandidate(result, source, materialHint) {
  const m = result?.metadata;
  if (materialHint !== "opaque" || !validBytes(source) || !validBytes(result?.buffer) ||
      !m || m.engine_version !== "1.1.0" || m.output_kind !== "isolated_candidate" ||
      m.recommendation !== "review_candidate" || m.technical_passed !== true ||
      m.quality?.passed !== true || m.processed !== true || m.background_removed !== true ||
      m.preview_only !== true || m.experimental !== true || m.requires_visual_review !== true ||
      m.original_preserved !== true || m.commercial_approved !== false || m.approved !== false ||
      m.automatic_approval !== false || m.automatic_cleanup_applied !== false ||
      m.storage_written !== false || m.final_ad_created !== false || m.publish_allowed !== false ||
      m.openai_used !== false || m.runway_used !== false || m.points_charged !== 0 ||
      m.ai_provider_cost_usd !== 0 || !["sharp", "onnx_u2netp"].includes(m.processing_engine) ||
      !HASH.test(m.source_sha256 ?? "") || !HASH.test(m.output_sha256 ?? "") ||
      sha(source) !== m.source_sha256 || sha(result.buffer) !== m.output_sha256) {
    fail("ASSET_CANDIDATE_REJECTED");
  }
  // Pin this recipe to the current unified-engine contract. Bump the recipe
  // whenever any dependency/config/model affecting the pixels is changed.
  const step = Array.isArray(m.steps) && m.steps.find(s =>
    s.engine === m.processing_engine && s.technical_passed === true);
  const report = step?.report;
  const engineVersion = m.processing_engine === "sharp" ? report?.processor_version : report?.engine_version;
  if (typeof engineVersion !== "string" || !VERSION.test(engineVersion))
    fail("ASSET_ENGINE_VERSION_MISSING");
  const recipe = {
    revision: "unified-isolation-pending-v1",
    unified_version: m.engine_version,
    engine: m.processing_engine,
    engine_version: engineVersion,
    mode: "automatic",
    material_hint: "opaque",
    sharp_version: sharp.versions.sharp,
    vips_version: sharp.versions.vips,
  };
  const fingerprint = sha(Buffer.from(JSON.stringify(recipe)));
  return { m, engineVersion, recipe, fingerprint };
}

async function inspectPng(buffer) {
  try {
    const image = sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: "error" });
    const m = await image.metadata();
    if (m.format !== "png" || m.hasAlpha !== true || (m.pages ?? 1) !== 1 ||
        m.depth !== "uchar" || !Number.isSafeInteger(m.width) || !Number.isSafeInteger(m.height) ||
        m.width < 1 || m.height < 1 || m.width > 4096 || m.height > 4096 ||
        m.width * m.height > MAX_PIXELS) fail("ASSET_INVALID_PNG");
    // Fully decode: metadata alone does not detect every corrupt PNG.
    const stats = await image.stats();
    const alpha = stats.channels[m.channels - 1];
    if (!alpha || alpha.min === 255 || alpha.max === 0) fail("ASSET_INVALID_ALPHA");
    return m;
  } catch (e) {
    if (e instanceof ProductAssetStorageError) throw e;
    fail("ASSET_INVALID_PNG");
  }
}

async function lookup(admin, path) {
  const { data, error } = await admin.from(TABLE).select("*").eq("storage_path", path).maybeSingle();
  if (error) fail("ASSET_DATABASE_READ_FAILED", 502);
  return data;
}
async function verifyStoredObject(admin, row) {
  const { data, error } = await admin.storage.from(BUCKET).download(row.storage_path);
  if (error || !data || data.size !== row.file_size_bytes || data.size > MAX_BYTES)
    fail("ASSET_STORAGE_VERIFY_FAILED", 502);
  const buffer = Buffer.from(await data.arrayBuffer());
  if (sha(buffer) !== row.output_sha256) fail("ASSET_STORAGE_HASH_MISMATCH", 409);
  return buffer;
}
function verifyRow(existing, expected) {
  for (const key of ["product_id", "asset_kind", "source_sha256", "output_sha256", "processing_fingerprint",
    "engine_name", "engine_version", "storage_bucket", "storage_path", "mime_type", "width", "height", "file_size_bytes"]) {
    if (existing?.[key] !== expected[key]) fail("ASSET_RECORD_MISMATCH", 409);
  }
  if (!["pending_review", "approved", "rejected", "revoked"].includes(existing.status))
    fail("ASSET_INVALID_STATUS", 409);
  if (existing.status === "approved" && (!existing.approved_by || !existing.approved_at))
    fail("ASSET_INVALID_APPROVAL", 409);
}
function response(row, reused, uploaded = false) {
  return { asset_id: row.id, status: row.status, output_sha256: row.output_sha256,
    source_sha256: row.source_sha256, processing_fingerprint: row.processing_fingerprint,
    width: row.width, height: row.height, storage_written: uploaded, record_created: !reused,
    existing_record_reused: reused, requires_visual_review: true,
    approved_by_this_operation: false, publish_allowed: false,
    openai_used: false, runway_used: false, points_charged: 0, ai_provider_cost_usd: 0 };
}

// Internal server function only. Call after a deliberate save request and
// prepareUnifiedVision, passing its actual in-memory result, never client data.
// No approval, publication, signed URLs, reuse in ads or point charges here.
export async function stageUnifiedProductAsset({ access, originalBuffer, result, materialHint } = {}) {
  validateAccess(access);
  if (!validBytes(originalBuffer) || !validBytes(result?.buffer)) fail("ASSET_INVALID_BUFFER");
  const source = Buffer.from(originalBuffer);
  const candidate = Buffer.from(result.buffer);
  const { m, engineVersion, recipe, fingerprint } = validateCandidate({ buffer: candidate, metadata: result.metadata }, source, materialHint);
  const metadata = await inspectPng(candidate);
  // Reauthorize using current session and DB state, rather than trusting a
  // prior request or a browser-supplied product/owner/approval.
  const fresh = await authorizeImageTemplate({ productId: access.product.id, templateVersionId: DRAFT_ID, allowDraftPreview: true });
  validateAccess(fresh);
  if (fresh.user.id !== access.user.id || fresh.shop.id !== access.shop.id ||
      fresh.product.id !== access.product.id || fresh.product.image_url !== access.product.image_url)
    fail("ASSET_SOURCE_CHANGED", 409);
  const latest = await loadTemplateProductImage(fresh);
  if (!validBytes(latest?.buffer) || sha(latest.buffer) !== m.source_sha256)
    fail("ASSET_SOURCE_CHANGED", 409);

  const row = {
    product_id: fresh.product.id,
    asset_kind: "isolated",
    source_sha256: m.source_sha256,
    output_sha256: m.output_sha256,
    processing_fingerprint: fingerprint,
    engine_name: m.processing_engine,
    engine_version: engineVersion,
    storage_bucket: BUCKET,
    storage_path: [fresh.product.id, m.source_sha256, fingerprint, m.output_sha256 + ".png"].join("/"),
    mime_type: "image/png", width: metadata.width, height: metadata.height,
    file_size_bytes: candidate.length, status: "pending_review",
    quality_report: { technical_passed: true, visual_review_required: true,
      warnings: Array.isArray(m.warnings) ? m.warnings.filter(w => typeof w === "string").slice(0, 50).map(w => w.slice(0, 128)) : [] },
    processing_metadata: { recipe, storage_version: PRODUCT_ASSET_STORAGE_VERSION,
      experimental: true, commercial_approved: false, original_preserved: true },
    created_by: fresh.user.id,
  };
  const admin = fresh.admin;
  let existing = await lookup(admin, row.storage_path);
  if (existing) {
    verifyRow(existing, row);
    await verifyStoredObject(admin, existing);
    return response(existing, true);
  }
  // Content-addressed path; never overwrite an existing object. A concurrent
  // upload or orphan from a prior failed DB write may only be reused if its
  // downloaded bytes match exactly. No unsafe deletion on ambiguous failures.
  const upload = await admin.storage.from(BUCKET).upload(row.storage_path, candidate, {
    contentType: "image/png", upsert: false, cacheControl: "0",
  });
  await verifyStoredObject(admin, row);
  const { data, error } = await admin.from(TABLE).insert(row).select("*").single();
  if (error || !data) {
    existing = await lookup(admin, row.storage_path);
    if (!existing) fail("ASSET_DATABASE_WRITE_FAILED", 502);
    verifyRow(existing, row);
    await verifyStoredObject(admin, existing);
    return response(existing, true, !upload.error);
  }
  verifyRow(data, row);
  if (data.status !== "pending_review") fail("ASSET_UNEXPECTED_STATUS", 409);
  return response(data, false, !upload.error);
}


// ZAHLA ASSET REVIEW — internal draft approval, not commercial release.
export const PRODUCT_ASSET_REVIEW_VERSION = "1.0.0";
const REVIEW_LINK_SECONDS = 120;

async function loadReviewContext({ productId, assetId, expectedOutputSha256 }) {
  if (!UUID.test(productId ?? "") || !UUID.test(assetId ?? "") ||
      !HASH.test(expectedOutputSha256 ?? "")) fail("ASSET_REVIEW_INVALID_REQUEST", 400);
  const access = await authorizeImageTemplate({ productId, templateVersionId: DRAFT_ID, allowDraftPreview: true });
  validateAccess(access);
  const { data: row, error } = await access.admin.from(TABLE).select("*")
    .eq("id", assetId).eq("product_id", productId).maybeSingle();
  if (error) fail("ASSET_DATABASE_READ_FAILED", 502);
  if (!row) fail("ASSET_NOT_FOUND", 404);
  if (row.product_id !== access.product.id || row.asset_kind !== "isolated" ||
      row.storage_bucket !== BUCKET || row.mime_type !== "image/png" ||
      !HASH.test(row.source_sha256 ?? "") || !HASH.test(row.processing_fingerprint ?? "") ||
      row.output_sha256 !== expectedOutputSha256 ||
      row.storage_path !== [productId, row.source_sha256, row.processing_fingerprint, row.output_sha256 + ".png"].join("/") ||
      !Number.isSafeInteger(row.file_size_bytes) || row.file_size_bytes < 1 || row.file_size_bytes > MAX_BYTES ||
      !["pending_review", "approved", "rejected", "revoked"].includes(row.status))
    fail("ASSET_REVIEW_RECORD_MISMATCH", 409);
  if (row.status === "approved" && (!row.approved_by || !row.approved_at)) fail("ASSET_INVALID_APPROVAL", 409);
  const original = await loadTemplateProductImage(access);
  if (!validBytes(original?.buffer) || sha(original.buffer) !== row.source_sha256) fail("ASSET_SOURCE_CHANGED", 409);
  const buffer = await verifyStoredObject(access.admin, row);
  const meta = await inspectPng(buffer);
  if (meta.width !== row.width || meta.height !== row.height) fail("ASSET_REVIEW_DIMENSIONS_MISMATCH", 409);
  const warnings = row.quality_report?.warnings;
  const recipe = row.processing_metadata?.recipe;
  const blockers = [];
  if (row.quality_report?.technical_passed !== true || row.quality_report?.visual_review_required !== true ||
      row.processing_metadata?.original_preserved !== true || !Array.isArray(warnings) ||
      warnings.some(w => typeof w !== "string")) blockers.push("ASSET_QUALITY_REPORT_INVALID");
  else if (warnings.length) blockers.push("ASSET_UNRESOLVED_QUALITY_WARNINGS");
  if (row.engine_name !== "sharp") blockers.push("ASSET_ENGINE_NOT_APPROVED_FOR_INTERNAL_REVIEW");
  // JSONB may reorder keys, so rebuild the original fixed recipe order.
  const ordered = recipe && { revision: recipe.revision, unified_version: recipe.unified_version,
    engine: recipe.engine, engine_version: recipe.engine_version, mode: recipe.mode,
    material_hint: recipe.material_hint, sharp_version: recipe.sharp_version, vips_version: recipe.vips_version };
  if (!ordered || ordered.revision !== "unified-isolation-pending-v1" || ordered.unified_version !== "1.1.0" ||
      ordered.engine !== row.engine_name || ordered.engine_version !== row.engine_version ||
      ordered.mode !== "automatic" || ordered.material_hint !== "opaque" ||
      sha(Buffer.from(JSON.stringify(ordered))) !== row.processing_fingerprint) blockers.push("ASSET_RECIPE_MISMATCH");
  return { access, row, blockers, warnings: Array.isArray(warnings) ? warnings : [] };
}
function reviewSummary({ row, blockers, warnings }) {
  return { review_version: PRODUCT_ASSET_REVIEW_VERSION, asset_id: row.id,
    status: row.status, source_sha256: row.source_sha256, output_sha256: row.output_sha256,
    width: row.width, height: row.height, warnings, approval_blockers: blockers,
    can_approve: row.status === "pending_review" && blockers.length === 0,
    can_reject: row.status === "pending_review", approved_at: row.approved_at ?? null,
    commercial_approved: false, publish_allowed: false, openai_used: false,
    runway_used: false, points_charged: 0, ai_provider_cost_usd: 0 };
}

// Only call from a same-origin authenticated server endpoint. The URL is a
// temporary bearer link: do not log, persist, or return to merchants.
export async function inspectProductAssetForReview(input = {}) {
  const context = await loadReviewContext(input);
  const { access, row } = context;
  const { data, error } = await access.admin.storage.from(BUCKET)
    .createSignedUrl(row.storage_path, REVIEW_LINK_SECONDS);
  if (error || typeof data?.signedUrl !== "string" || !data.signedUrl.startsWith("https://"))
    fail("ASSET_REVIEW_LINK_FAILED", 502);
  return { ...reviewSummary(context), review_url: data.signedUrl, review_url_expires_in: REVIEW_LINK_SECONDS };
}

// Only pending rows can be decided. Rejected rows remain private for audit.
// Approval means visual acceptance for the internal draft workflow only.
export async function decideProductAssetReview(input = {}) {
  const { decision, visualConfirmed, note } = input;
  if (!["approve", "reject"].includes(decision) || visualConfirmed !== true ||
      typeof note !== "string" || !note.trim() || note.trim().length > 500)
    fail("ASSET_REVIEW_CONFIRMATION_REQUIRED", 400);
  const context = await loadReviewContext(input);
  const { access, row, blockers } = context;
  if (row.status !== "pending_review") fail("ASSET_REVIEW_ALREADY_DECIDED", 409);
  if (decision === "approve" && blockers.length) fail("ASSET_REVIEW_APPROVAL_BLOCKED", 409);
  const now = new Date().toISOString();
  const approved = decision === "approve";
  const status = approved ? "approved" : "rejected";
  const patch = { status, approved_by: approved ? access.user.id : null,
    approved_at: approved ? now : null, updated_at: now,
    processing_metadata: { ...row.processing_metadata, review: {
      version: PRODUCT_ASSET_REVIEW_VERSION, decision, reviewed_by: access.user.id,
      reviewed_at: now, note: note.trim(), output_sha256: row.output_sha256,
      scope: "internal_draft_only", commercial_approved: false } } };
  // Conditional update prevents concurrent approve/reject from overwriting a decision.
  const { data, error } = await access.admin.from(TABLE).update(patch)
    .eq("id", row.id).eq("product_id", row.product_id).eq("status", "pending_review")
    .eq("output_sha256", row.output_sha256).eq("source_sha256", row.source_sha256)
    .eq("processing_fingerprint", row.processing_fingerprint).eq("updated_at", row.updated_at)
    .select("*").maybeSingle();
  if (error) fail("ASSET_REVIEW_WRITE_FAILED", 502);
  if (!data) fail("ASSET_REVIEW_CONFLICT", 409);
  if (data.status !== status || data.id !== row.id) fail("ASSET_REVIEW_WRITE_MISMATCH", 502);
  return { ...reviewSummary({ ...context, row: data }), decision_recorded: true,
    approved_by_this_operation: approved, review_note: note.trim() };
}
// END OF FILE — ZAHLA PRODUCT ASSET STORAGE v1.1.0

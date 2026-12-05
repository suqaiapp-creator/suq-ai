import "server-only";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { authorizeImageTemplate } from "./template-access";
import { loadTemplateProductImage } from "./template-storage";

export const PRODUCT_ASSET_STORAGE_VERSION = "1.0.0";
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
// END OF FILE — ZAHLA PRODUCT ASSET STORAGE v1.0.0

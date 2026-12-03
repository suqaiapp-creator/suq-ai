import "server-only";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { BACKGROUND_REMOVAL_CONFIG } from "./background-removal-config";
import { processProductImage } from "./product-image-processor";
import { removeProductBackground } from "./background-removal-engine";
import { selectValidatedProductImage } from "./image-quality-validator";

export const VISION_LAB_VERSION = "1.0.0";
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const RSS_GUARD_BYTES = 1400 * 1024 * 1024;
const DRAFT_VERSION_IDS = new Set([
  "2fbff819-7ae3-470f-bdd7-a56e7f12ab90",
  "b11a263b-3b68-42ab-96ab-fdb865df5def",
]);
const SAFETY = Object.freeze({
  experimental: true, commercial_approved: false,
  requires_visual_review: true, openai_used: false, runway_used: false,
  ai_provider_cost_usd: 0, points_charged: 0, final_ad_created: false,
});
let active = false;

export class VisionLabError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = "VisionLabError";
    this.code = code;
    this.status = status;
  }
}

function validBuffer(value) {
  return Buffer.isBuffer(value) && value.length > 0 && value.length <= MAX_IMAGE_BYTES;
}
function sha(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}
function memory() {
  const m = process.memoryUsage();
  return { rss_bytes: m.rss, heap_used_bytes: m.heapUsed,
    external_bytes: m.external, array_buffers_bytes: m.arrayBuffers };
}
function elapsed(start) { return Math.round(performance.now() - start); }

// access must be the server-side result of authorizeImageTemplate, never request JSON.
// The future API must re-authorize every request and load the stored product image.
function assertAccess(access) {
  if (access?.authorized !== true || access?.profile?.is_super_admin !== true ||
      access?.version?.status !== "draft" || !DRAFT_VERSION_IDS.has(access.version.id)) {
    throw new VisionLabError("VISION_LAB_FORBIDDEN", 403, "المختبر متاح للسوبر أدمن في الإصدارات التجريبية فقط");
  }
  const c = BACKGROUND_REMOVAL_CONFIG;
  if (c?.enabled !== true || c.experimental !== true || c.adminOnly !== true ||
      c.commercialApproved !== false || c.safety?.allowPublishedTemplates !== false ||
      c.safety.allowExternalImageUpload !== false || c.safety.allowOpenAI !== false ||
      c.safety.allowRunway !== false || c.safety.allowPointsCharge !== false ||
      c.safety.allowFinalAdCreation !== false) {
    throw new VisionLabError("VISION_LAB_DISABLED", 403, "إعدادات أمان المختبر لا تسمح بالتشغيل");
  }
}

function skipped(engine, reason) {
  return { engine, buffer: null, metadata: {
    ...SAFETY, attempted: false, processed: false, technical_passed: false,
    status: "skipped", reason, elapsed_ms: 0,
  }};
}
function safeQuality(q) {
  if (!q || typeof q !== "object") return null;
  return { validator_version: q.validator_version ?? null,
    passed: q.passed === true, status: q.status ?? null,
    errors: Array.isArray(q.errors) ? q.errors.slice(0, 20) : [],
    warnings: Array.isArray(q.warnings) ? q.warnings.slice(0, 20) : [],
    metrics: q.metrics ?? null, requires_visual_review: true };
}

async function runCandidate(engine, original, execute) {
  if (memory().rss_bytes >= RSS_GUARD_BYTES) return skipped(engine, "rss_guard_reached");
  const start = performance.now();
  const before = memory();
  const cpuStart = process.cpuUsage();
  let buffer = null;
  let metadata;
  try {
    // Each engine gets its own copy of the same original, not another engine's output.
    const result = await execute(Buffer.from(original));
    const report = result?.metadata ?? {};
    // Do not expose raw exceptions, file paths or unrestricted internal metadata.
    const details = {};
    for (const key of ["processor_version", "engine_version", "reason", "source_width",
      "source_height", "low_resolution", "quality_warning", "model_executed",
      "model_verified", "removed_pixels", "white_halo_reduced_pixels",
      "isolated_noise_removed_pixels", "output_width", "output_height", "width", "height",
      "crop_applied", "processing_ms"]) {
      if (["string", "number", "boolean"].includes(typeof report[key]) || report[key] === null) details[key] = report[key];
    }
    metadata = { ...details, attempted: true, processed: false, technical_passed: false,
      status: "no_result", reason: details.reason ?? "no_processed_image" };
    if (report.processed === true && validBuffer(result.buffer)) {
      // Retain the candidate for visual inspection even if the technical validator rejects it.
      // Never use the validator's original-image fallback as a successful candidate.
      buffer = result.buffer;
      const validation = await selectValidatedProductImage({
        originalBuffer: Buffer.from(original), processedBuffer: buffer,
      });
      const quality = safeQuality(validation?.metadata?.quality);
      const passed = validation?.metadata?.processed === true && quality?.passed === true && validBuffer(validation?.buffer);
      metadata = { ...metadata, processed: true, technical_passed: passed,
        status: passed ? "visual_review_required" : "technical_rejected",
        quality, output_bytes: buffer.length, output_sha256: sha(buffer) };
    }
  } catch {
    metadata = { attempted: true, processed: buffer !== null, technical_passed: false,
      status: "technical_rejected", reason: "candidate_or_validation_failed" };
  }
  const cpu = process.cpuUsage(cpuStart);
  const after = memory();
  return { engine, buffer, metadata: { ...metadata, ...SAFETY,
    elapsed_ms: elapsed(start), process_cpu_ms: Math.round((cpu.user + cpu.system) / 1000),
    memory_before: before, memory_after: after,
    rss_delta_bytes: after.rss_bytes - before.rss_bytes,
    measurement_scope: "process_wide_snapshots_not_peak_or_billing",
  }};
}

// Internal server helper only. It does not expose an endpoint, persist files, create ads,
// make network requests, debit points, or automatically choose a winning candidate.
export async function compareProductIsolation({ access, originalBuffer } = {}) {
  assertAccess(access);
  if (!validBuffer(originalBuffer)) throw new VisionLabError("INVALID_SOURCE_IMAGE", 400, "صورة المنتج غير صالحة");
  if (active) throw new VisionLabError("VISION_LAB_BUSY", 429, "المختبر مشغول بتجربة أخرى");
  if (memory().rss_bytes >= RSS_GUARD_BYTES) throw new VisionLabError("VISION_LAB_MEMORY_GUARD", 503, "الذاكرة الحالية لا تسمح بتجربة جديدة");
  active = true;
  const start = performance.now();
  try {
    const before = memory();
    const original = Buffer.from(originalBuffer);
    const originalHash = sha(original);
    const basic = await runCandidate("sharp", original, input =>
      processProductImage(input, { removeWhiteBackground: true }));
    const advanced = await runCandidate("onnx_u2netp", original, input =>
      removeProductBackground(input, { experimental: true,
        isSuperAdmin: access.profile.is_super_admin === true,
        templateStatus: access.version.status }));
    const future = skipped("birefnet", "model_not_installed_or_approved");
    if (sha(originalBuffer) !== originalHash || sha(original) !== originalHash) {
      throw new VisionLabError("SOURCE_INTEGRITY_FAILED", 500, "تعذر التحقق من سلامة الصورة الأصلية");
    }
    return { original: { buffer: original, sha256: originalHash, bytes: original.length },
      candidates: [basic, advanced, future], metadata: {
        ...SAFETY, vision_lab_version: VISION_LAB_VERSION, original_preserved: true,
        original_sha256: originalHash, automatic_selection: false, winner: null,
        total_elapsed_ms: elapsed(start), memory_before: before, memory_after: memory(),
        rss_guard_bytes: RSS_GUARD_BYTES,
        measurement_scope: "process_wide_snapshots_not_peak_or_billing",
        concurrency_scope: "one_lab_job_per_process_not_global",
        storage_written: false, external_upload_used: false,
      }};
  } finally { active = false; }
}

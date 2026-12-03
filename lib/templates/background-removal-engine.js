import "server-only";
import sharp from "sharp";
import { BACKGROUND_REMOVAL_CONFIG } from "./background-removal-config";
import { loadBackgroundRemovalModel } from "./background-removal-loader";

export const BACKGROUND_REMOVAL_ENGINE_VERSION = "1.2.0";
const CONFIG = BACKGROUND_REMOVAL_CONFIG;
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);
let sessionPromise = null;
let activeJobs = 0;

async function createModelSession() {
  const ort = await import("onnxruntime-node");
  const model = await loadBackgroundRemovalModel();
  const session = await ort.InferenceSession.create(new Uint8Array(model.buffer), {
    executionProviders: ["cpu"], graphOptimizationLevel: "all",
    intraOpNumThreads: 1, interOpNumThreads: 1,
  });
  if (session.inputNames.length !== 1 || session.outputNames.length === 0) {
    await session.release();
    throw new Error("INVALID_MODEL_INTERFACE");
  }
  return { ort, session, modelMetadata: model.metadata };
}
async function getModelSession() {
  if (!sessionPromise) sessionPromise = createModelSession().catch(error => {
    sessionPromise = null; throw error;
  });
  return sessionPromise;
}
async function validateImage(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error("INVALID_IMAGE_BUFFER");
  if (buffer.length > CONFIG.limits.maxImageBytes) throw new Error("IMAGE_TOO_LARGE");
  const metadata = await sharp(buffer, { limitInputPixels: CONFIG.limits.maxImagePixels, failOn: "error" }).metadata();
  if (!ALLOWED_FORMATS.has(metadata.format)) throw new Error("UNSUPPORTED_IMAGE_FORMAT");
  if (!metadata.width || !metadata.height || metadata.width * metadata.height > CONFIG.limits.maxImagePixels) throw new Error("INVALID_IMAGE_DIMENSIONS");
  if ((metadata.pages || 1) > 1) throw new Error("ANIMATED_IMAGE_NOT_SUPPORTED");
  return metadata;
}
async function prepareImage(buffer) {
  const result = await sharp(buffer, { limitInputPixels: CONFIG.limits.maxImagePixels, failOn: "error" })
    .rotate().resize({ width: CONFIG.limits.maxProcessingDimension, height: CONFIG.limits.maxProcessingDimension, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (result.info.channels !== 4) throw new Error("INVALID_PREPARED_IMAGE");
  return result;
}
async function createInputTensor(ort, prepared) {
  const width = CONFIG.model.inputWidth, height = CONFIG.model.inputHeight;
  const pixelCount = width * height;
  const rgb = await sharp(prepared.data, { raw: { width: prepared.info.width, height: prepared.info.height, channels: 4 } })
    .removeAlpha().resize(width, height, { fit: "fill" }).raw().toBuffer();
  const tensorData = new Float32Array(pixelCount * 3);
  const means = [0.485, 0.456, 0.406], deviations = [0.229, 0.224, 0.225];
  let maximum = 0;
  for (let i = 0; i < rgb.length; i++) maximum = Math.max(maximum, rgb[i]);
  if (maximum <= 0 || rgb.length !== pixelCount * 3) throw new Error("EMPTY_OR_INVALID_MODEL_INPUT");
  for (let i = 0; i < pixelCount; i++) for (let c = 0; c < 3; c++) {
    tensorData[c * pixelCount + i] = (rgb[i * 3 + c] / maximum - means[c]) / deviations[c];
  }
  return new ort.Tensor("float32", tensorData, [1, 3, height, width]);
}
function createMask(output) {
  if (!output || !output.data || !Array.isArray(output.dims)) throw new Error("INVALID_MODEL_OUTPUT");
  const d = output.dims;
  if (d.length !== 4 || d[0] !== 1 || d[1] !== 1) throw new Error("INVALID_MASK_DIMENSIONS");
  const height = d[2], width = d[3];
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 || width > 1024 || height > 1024) throw new Error("INVALID_MASK_SIZE");
  const n = width * height;
  if (output.data.length !== n) throw new Error("INVALID_MASK_DATA");
  let minimum = Infinity, maximum = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = Number(output.data[i]);
    if (!Number.isFinite(v)) throw new Error("INVALID_MASK_VALUE");
    minimum = Math.min(minimum, v); maximum = Math.max(maximum, v);
  }
  const range = maximum - minimum;
  if (range < 0.000001) throw new Error("EMPTY_SEGMENTATION_MASK");
  const mask = Buffer.alloc(n);
  for (let i = 0; i < n; i++) mask[i] = Math.max(0, Math.min(255, Math.round((Number(output.data[i]) - minimum) / range * 255)));
  return { buffer: mask, width, height };
}
function refineAlpha(value) {
  if (value <= 8) return 0;
  if (value >= 247) return 255;
  return Math.round((value - 8) * 255 / 239);
}
// Bounded, non-propagating colour-guided refinement of uncertain edges.
// Confident foreground/background and original RGB remain untouched.
function refineEdges(rgb, mask, width, height) {
  const result = Buffer.from(mask);
  const radius = Math.max(2, Math.min(8, Math.round(Math.max(width, height) / 160)));
  let changed = 0;
  const offsets = [-radius, 0, radius];
  for (let y = radius; y < height - radius; y++) for (let x = radius; x < width - radius; x++) {
    const i = y * width + x, a = mask[i];
    if (a < 16 || a > 239) continue;
    let fg = 0, bg = 0, fgCount = 0, bgCount = 0;
    for (const dy of offsets) for (const dx of offsets) {
      if (!dx && !dy) continue;
      const j = (y + dy) * width + x + dx, b = mask[j];
      if (b < 16 || b > 239) {
        const dr = rgb[i*4] - rgb[j*4], dg = rgb[i*4+1] - rgb[j*4+1], db = rgb[i*4+2] - rgb[j*4+2];
        const weight = Math.exp(-(dr*dr + dg*dg + db*db) / 2400);
        if (b > 239) { fg += weight; fgCount++; } else { bg += weight; bgCount++; }
      }
    }
    if (!fgCount || !bgCount) continue;
    fg /= fgCount; bg /= bgCount;
    if (fg + bg < 0.25 || Math.abs(fg-bg) < 0.12) continue;
    const target = 255 * fg / (fg + bg);
    const delta = Math.max(-32, Math.min(32, (target-a)*0.55));
    result[i] = Math.round(Math.max(0, Math.min(255, a+delta)));
    if (result[i] !== a) changed++;
  }
  return { mask: result, changed, radius };
}
function measureAlpha(rgba, width, height) {
  let transparentPixels = 0, foregroundPixels = 0, partialPixels = 0;
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const a = rgba[(y * width + x) * 4 + 3];
    if (a <= 15) transparentPixels++;
    else {
      if (a >= 240) foregroundPixels++; else partialPixels++;
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
  }
  const n = width * height;
  return { transparent_pixels: transparentPixels, foreground_pixels: foregroundPixels, partial_pixels: partialPixels,
    foreground_ratio: foregroundPixels / n, transparent_ratio: transparentPixels / n,
    bounds: right < left ? null : { left, top, width: right - left + 1, height: bottom - top + 1 } };
}
async function applyMask(prepared, mask) {
  const width = prepared.info.width, height = prepared.info.height;
  const resizedMask = await sharp(mask.buffer, { raw: { width: mask.width, height: mask.height, channels: 1 } })
    .resize(width, height, { fit: "fill", kernel: "cubic" }).greyscale().raw().toBuffer();
  if (resizedMask.length !== width * height) throw new Error("INVALID_RESIZED_MASK");
  const edge = refineEdges(prepared.data, resizedMask, width, height);
  function buildAlpha(values) {
    const rgba = Buffer.from(prepared.data);
    let refinedPixels = 0;
    for (let i = 0; i < width * height; i++) {
      const p = i * 4 + 3;
      const refined = refineAlpha(values[i]);
      if (refined !== resizedMask[i]) refinedPixels++;
      rgba[p] = Math.round(rgba[p] * refined / 255);
      if (rgba[p] <= 8) rgba[p] = 0;
    }
    return { rgba, refinedPixels, stats: measureAlpha(rgba, width, height) };
  }
  const baseline = buildAlpha(resizedMask);
  let selected = edge.changed ? buildAlpha(edge.mask) : baseline;
  function valid(s) {
    const b = s.bounds;
    return b && s.foreground_ratio >= 0.01 && s.transparent_ratio >= 0.01 && b.left > 0 && b.top > 0 && b.left+b.width < width && b.top+b.height < height;
  }
  if (!valid(baseline.stats)) throw new Error("SEGMENTATION_QUALITY_REJECTED");
  const area = s => s.foreground_pixels + s.partial_pixels;
  const changeRatio = Math.abs(area(selected.stats)-area(baseline.stats))/Math.max(1,area(baseline.stats));
  const b0 = baseline.stats.bounds, b1 = selected.stats.bounds;
  const boundsSafe = b1 && Math.abs(b0.left-b1.left)<=edge.radius && Math.abs(b0.top-b1.top)<=edge.radius && Math.abs(b0.left+b0.width-b1.left-b1.width)<=edge.radius && Math.abs(b0.top+b0.height-b1.top-b1.height)<=edge.radius;
  const edgeAccepted = edge.changed > 0 && valid(selected.stats) && changeRatio <= 0.025 && boundsSafe;
  if (!edgeAccepted) selected = baseline;
  const { rgba, refinedPixels, stats: before } = selected;
  const b = before.bounds;
  const pad = Math.max(4, Math.ceil(Math.max(b.width, b.height) * 0.045));
  const left = Math.max(0, b.left - pad), top = Math.max(0, b.top - pad);
  const right = Math.min(width, b.left + b.width + pad), bottom = Math.min(height, b.top + b.height + pad);
  const outWidth = right - left, outHeight = bottom - top;
  const cropped = await sharp(rgba, { raw: { width, height, channels: 4 } })
    .extract({ left, top, width: outWidth, height: outHeight }).raw().toBuffer();
  const after = measureAlpha(cropped, outWidth, outHeight);
  const cropSafe = after.bounds && after.bounds.left > 0 && after.bounds.top > 0 && after.bounds.left + after.bounds.width < outWidth && after.bounds.top + after.bounds.height < outHeight && after.transparent_ratio >= 0.12;
  const finalData = cropSafe ? cropped : rgba;
  const finalWidth = cropSafe ? outWidth : width, finalHeight = cropSafe ? outHeight : height;
  const finalStats = cropSafe ? after : before;
  const buffer = await sharp(finalData, { raw: { width: finalWidth, height: finalHeight, channels: 4 } }).png().toBuffer();
  if (buffer.length > CONFIG.limits.maxImageBytes) throw new Error("OUTPUT_IMAGE_TOO_LARGE");
  return { buffer, metadata: {
    width: finalWidth, height: finalHeight,
    transparent_pixels: finalStats.transparent_pixels, foreground_pixels: finalStats.foreground_pixels,
    partial_pixels: finalStats.partial_pixels, foreground_ratio: finalStats.foreground_ratio,
    transparent_ratio: finalStats.transparent_ratio, output_format: "png",
    mask_refinement_version: "1.1.0", refined_alpha_pixels: refinedPixels,
    edge_refinement_applied: edgeAccepted, edge_refinement_pixels: edgeAccepted ? edge.changed : 0,
    edge_refinement_candidate_pixels: edge.changed, edge_refinement_radius: edge.radius,
    edge_refinement_fallback: edge.changed > 0 && !edgeAccepted,
    mask_width: mask.width, mask_height: mask.height, working_width: width, working_height: height,
    crop_applied: cropSafe, crop_bounds: cropSafe ? { left, top, width: outWidth, height: outHeight } : null,
    pre_crop_product_bounds: b, pre_crop_transparent_ratio: before.transparent_ratio,
    pre_crop_foreground_ratio: before.foreground_ratio, rgb_adjusted: false,
  } };
}
function fallback(buffer, reason, startedAt, extra = {}) {
  return { buffer: Buffer.isBuffer(buffer) ? Buffer.from(buffer) : null, metadata: {
    engine_version: BACKGROUND_REMOVAL_ENGINE_VERSION, ...extra, processed: false, reason,
    original_preserved: true, fallback_used: true, requires_visual_review: true,
    experimental: true, commercial_approved: false, processing_ms: Date.now() - startedAt,
    openai_used: false, runway_used: false, points_charged: 0, ai_provider_cost_usd: 0, final_ad_created: false,
  } };
}
export async function removeProductBackground(buffer, options = {}) {
  const startedAt = Date.now();
  let jobStarted = false, modelExecuted = false;
  try {
    const source = await validateImage(buffer);
    if (CONFIG.enabled !== true) return fallback(buffer, "engine_disabled", startedAt);
    if (CONFIG.experimental !== true || options.experimental !== true) return fallback(buffer, "experimental_mode_required", startedAt);
    if (CONFIG.adminOnly === true && options.isSuperAdmin !== true) return fallback(buffer, "super_admin_required", startedAt);
    if (options.templateStatus !== "draft") return fallback(buffer, "draft_template_required", startedAt);
    if (activeJobs >= CONFIG.limits.maxConcurrentJobs) return fallback(buffer, "engine_busy", startedAt);
    activeJobs++; jobStarted = true;
    const prepared = await prepareImage(buffer);
    if (CONFIG.processing.preserveTransparency === true) {
      for (let i = 3; i < prepared.data.length; i += 4) if (prepared.data[i] < 250) return fallback(buffer, "existing_transparency_preserved", startedAt);
    }
    const { ort, session, modelMetadata } = await getModelSession();
    const tensor = await createInputTensor(ort, prepared);
    let outputs;
    try {
      outputs = await session.run({ [session.inputNames[0]]: tensor });
      modelExecuted = true;
      const mask = createMask(outputs[session.outputNames[0]]);
      const result = await applyMask(prepared, mask);
      if (Date.now() - startedAt > CONFIG.limits.targetTimeoutMs) return fallback(buffer, "processing_time_exceeded", startedAt, { model_executed: true });
      return { buffer: result.buffer, metadata: {
        ...modelMetadata, ...result.metadata, engine_version: BACKGROUND_REMOVAL_ENGINE_VERSION,
        processed: true, reason: "experimental_background_removed", model_executed: true,
        source_width: source.width, source_height: source.height, source_format: source.format,
        original_preserved: true, fallback_used: false, requires_visual_review: true,
        experimental: true, commercial_approved: false, processing_ms: Date.now() - startedAt,
        openai_used: false, runway_used: false, points_charged: 0, ai_provider_cost_usd: 0, final_ad_created: false,
      } };
    } finally {
      tensor.dispose?.();
      if (outputs) for (const output of Object.values(outputs)) output?.dispose?.();
    }
  } catch (error) {
    return fallback(buffer, "background_removal_failed", startedAt, { model_executed: modelExecuted, error_code: String(error?.message || "UNKNOWN_ERROR").slice(0, 300) });
  } finally {
    if (jobStarted) activeJobs = Math.max(0, activeJobs - 1);
  }
}
export function getBackgroundRemovalStatus() {
  return { engine_version: BACKGROUND_REMOVAL_ENGINE_VERSION, enabled: CONFIG.enabled === true,
    experimental: true, admin_only: true, commercial_approved: false, model_name: CONFIG.model.name,
    execution_provider: "cpu", active_jobs: activeJobs, max_concurrent_jobs: CONFIG.limits.maxConcurrentJobs,
    openai_used: false, runway_used: false, points_charged: 0 };
}

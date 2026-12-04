/**
 * Zahla Smart Vision — advisory policy for the experimental Vision Lab.
 * No inference, network calls, persistence or approval authority.
 * May run in the browser for display only; never trust its result for server authorization.
 */
export const SMART_VISION_VERSION = "1.0.0";
const ENGINES = ["sharp", "onnx_u2netp", "birefnet"];
const DRAFT_IDS = new Set([
  "2fbff819-7ae3-470f-bdd7-a56e7f12ab90",
  "b11a263b-3b68-42ab-96ab-fdb865df5def",
]);
const HASH = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const SAFETY = Object.freeze({ experimental: true, advisory_only: true,
  commercial_approved: false, automatic_selection: false, winner: null,
  requires_visual_review: true, approved: false, publish_allowed: false,
  storage_written: false, final_ad_created: false,
  openai_used: false, runway_used: false, ai_provider_cost_usd: 0, points_charged: 0 });
const LIMITS = Object.freeze({ max_source_bytes: 20 * 1024 * 1024,
  max_source_pixels: 25000000, min_source_side: 512, min_candidate_side: 256 });
function object(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
function positive(v) { return Number.isSafeInteger(v) && v > 0; }
function hash(v) { return typeof v === "string" && HASH.test(v); }
function reportIdentity(r) {
  if (!object(r) || r.success !== true || r.template?.status !== "draft" ||
      !DRAFT_IDS.has(r.template?.version_id) || typeof r.product?.id !== "string" ||
      !UUID.test(r.product.id) || !hash(r.original?.sha256) || !positive(r.original?.bytes) ||
      r.original.bytes > LIMITS.max_source_bytes || !Array.isArray(r.candidates) ||
      r.candidates.length > ENGINES.length) return false;
  const seen = new Set();
  for (const c of r.candidates) {
    if (!object(c) || !ENGINES.includes(c.engine) || seen.has(c.engine) || !object(c.metadata)) return false;
    seen.add(c.engine);
  }
  return true;
}
function sameSource(a, b) {
  return a.product.id === b.product.id && a.template.version_id === b.template.version_id &&
    a.original.sha256 === b.original.sha256 && a.original.bytes === b.original.bytes;
}
function sourceDimensions(r) {
  // These are full source dimensions reported by the API, NOT the preview dimensions.
  const w = r.original?.display_image?.source_width;
  const h = r.original?.display_image?.source_height;
  if (!positive(w) || !positive(h) || w * h > LIMITS.max_source_pixels) return null;
  return { width: w, height: h };
}
function inspectCandidate(c, engine) {
  const m = c?.metadata;
  const q = m?.quality;
  const flags = [];
  let state = "not_run";
  if (m?.attempted === true || m?.processed === true) {
    const valid = m.attempted === true && m.processed === true && m.technical_passed === true &&
      m.status === "visual_review_required" && q?.passed === true && Array.isArray(q.errors) &&
      q.errors.length === 0 && Array.isArray(q.warnings) && hash(m.output_sha256) &&
      positive(m.output_bytes) && m.output_bytes <= LIMITS.max_source_bytes;
    state = valid ? "review_required" : "technical_rejected";
    if (!valid) flags.push("TECHNICAL_CHECK_NOT_PASSED");
    if (valid && c.display_available !== true) { state = "preview_unavailable"; flags.push("PREVIEW_UNAVAILABLE"); }
    if (m.low_resolution === true || m.quality_warning === "low_resolution_source" ||
        (Array.isArray(q?.warnings) && q.warnings.includes("LOW_RESOLUTION_IMAGE"))) flags.push("LOW_RESOLUTION_IMAGE");
    if (Array.isArray(q?.warnings) && q.warnings.length) flags.push("VALIDATOR_WARNINGS");
    if (m.source_border_touched === true || m.quality_warning === "foreground_touches_source_border") flags.push("SOURCE_BORDER_TOUCHED");
    const w = q?.metrics?.width, h = q?.metrics?.height;
    if (positive(w) && positive(h)) {
      if (Math.min(w,h) < LIMITS.min_candidate_side) flags.push("SMALL_CANDIDATE");
    } else if (valid) flags.push("OUTPUT_DIMENSIONS_UNKNOWN");
    const bounds = q?.metrics?.product_bounds;
    if (positive(bounds?.width) && positive(bounds?.height) &&
        Math.min(bounds.width,bounds.height) < LIMITS.min_candidate_side) flags.push("SMALL_PRODUCT_BOUNDS");
  }
  return { engine, state, flags: [...new Set(flags)],
    reason: typeof m?.reason === "string" ? m.reason.slice(0, 120) : null,
    elapsed_ms: Number.isFinite(m?.elapsed_ms) && m.elapsed_ms >= 0 ? m.elapsed_ms : null,
    output_sha256: hash(m?.output_sha256) ? m.output_sha256 : null,
    visual_quality_proven: false };
}
function result(fields) { return { ...SAFETY, smart_vision_version: SMART_VISION_VERSION,
  policy_limits: { ...LIMITS }, ...fields }; }
function invalid(reason) { return result({ status: "comparison_invalid", reason,
  source: null, background_hint: "unknown", candidates: [], review_order: [],
  next_engine_to_test: null, recommended_action: "repeat_comparison" }); }

/** Accept the actual response objects from the two existing Lab APIs.
 * The first report is required; the independent BiRefNet report is optional.
 * Source binding checks prevent accidental comparison of different products/images.
 * These are heuristic review priorities, not measured visual-quality scores.
 */
export function evaluateSmartVision(input = {}) {
  if (!object(input)) return invalid("INVALID_INPUT");
  const { baseline, birefnet = null } = input;
  if (!reportIdentity(baseline) || !baseline.candidates.some(c => c.engine === "sharp") ||
      !baseline.candidates.some(c => c.engine === "onnx_u2netp") ||
      baseline.candidates.some(c => c.engine === "birefnet" &&
        (c.metadata.attempted === true || c.metadata.processed === true))) return invalid("INVALID_BASELINE");
  if (birefnet !== null && (!reportIdentity(birefnet) || !sameSource(baseline,birefnet) ||
      birefnet.candidates.length !== 1 || birefnet.candidates[0].engine !== "birefnet")) return invalid("INDEPENDENT_REPORT_MISMATCH");
  const dims = sourceDimensions(baseline);
  const otherDims = birefnet ? sourceDimensions(birefnet) : null;
  if (dims && otherDims && (dims.width !== otherDims.width || dims.height !== otherDims.height)) return invalid("SOURCE_DIMENSIONS_MISMATCH");
  const sharp = baseline.candidates.find(c => c.engine === "sharp");
  const u2 = baseline.candidates.find(c => c.engine === "onnx_u2netp");
  const bi = birefnet?.candidates?.[0];
  const candidates = [inspectCandidate(sharp,"sharp"),inspectCandidate(u2,"onnx_u2netp"),inspectCandidate(bi,"birefnet")];
  const src = dims ?? otherDims;
  const lowSource = src ? Math.min(src.width,src.height) < LIMITS.min_source_side :
    [sharp,u2,bi].some(c => c?.metadata?.low_resolution === true);
  const backgroundHint = sharp.metadata.reason === "non_white_corners" ? "non_white_corners" :
    sharp.metadata.reason === "white_background_candidate" ? "white_background_candidate" : "unknown";
  const eligible = candidates.filter(c => c.state === "review_required");
  const clean = eligible.filter(c => c.flags.length === 0);
  const order = backgroundHint === "non_white_corners" ? ["birefnet","onnx_u2netp","sharp"] :
    ["onnx_u2netp","sharp","birefnet"];
  // Warning-free candidates first, then flagged candidates for diagnosis only.
  const reviewOrder = [...order.filter(e => clean.some(c => c.engine === e)),
    ...order.filter(e => eligible.some(c => c.engine === e && c.flags.length > 0))];
  const common = { source: { product_id: baseline.product.id, template_version_id: baseline.template.version_id,
    sha256: baseline.original.sha256, bytes: baseline.original.bytes, dimensions: src,
    low_resolution: lowSource, independent_report_matched: birefnet !== null },
    background_hint: backgroundHint, candidates, review_order: reviewOrder,
    review_priority_only: true, next_engine_to_test: null };
  if (lowSource) return result({ ...common, status: "source_quality_warning", reason: "LOW_SOURCE_RESOLUTION",
    recommended_action: "request_higher_resolution_source" });
  if (!src) return result({ ...common, status: "source_quality_unknown", reason: "SOURCE_DIMENSIONS_UNAVAILABLE",
    recommended_action: "inspect_source_before_review" });
  if (!birefnet && (backgroundHint === "non_white_corners" || !clean.length)) return result({ ...common,
    status: "additional_test_recommended", reason: "ADDITIONAL_ISOLATION_CANDIDATE_NEEDED",
    next_engine_to_test: "birefnet", recommended_action: "run_independent_birefnet" });
  if (!eligible.length) return result({ ...common, status: "no_reviewable_candidate", reason: "NO_VALID_PREVIEW",
    recommended_action: "retry_or_request_better_source" });
  return result({ ...common, status: "visual_review_required", reason: "TECHNICAL_PASS_NOT_VISUAL_PROOF",
    recommended_action: "compare_edges_details_and_internal_gaps",
    optional_next_engine: !birefnet ? "birefnet" : null });
}

import "server-only";
import sharp from "sharp";

export const PRODUCT_ENHANCEMENT_ENGINE_VERSION = "1.0.0";
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_PIXELS = 25000000;

export async function enhanceProductImage(buffer, options = {}) {
  const startedAt = Date.now();
  const result = (reason, extra = {}, output = buffer) => ({
    buffer: output,
    metadata: {
      engine_version: PRODUCT_ENHANCEMENT_ENGINE_VERSION,
      processed: false, reason, original_preserved: true,
      experimental: true, commercial_approved: false,
      requires_visual_review: true, openai_used: false,
      runway_used: false, points_charged: 0, ai_provider_cost_usd: 0,
      final_ad_created: false, processing_ms: Date.now() - startedAt,
      ...extra,
    },
  });
  try {
    if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_BYTES) return result("invalid_input");
    if (options.enabled !== true || options.experimental !== true || options.isSuperAdmin !== true || options.templateStatus !== "draft") return result("experimental_access_required");
    const image = sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: "error" });
    const meta = await image.metadata();
    if (meta.format !== "png" || !meta.hasAlpha || !meta.width || !meta.height || meta.width * meta.height > MAX_PIXELS || (meta.pages ?? 1) > 1) return result("transparent_png_required");
    const { data, info } = await image.toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.channels !== 4) return result("unsupported_channels");
    const hist = new Uint32Array(256);
    let opaque = 0, transparent = 0;
    for (let p = 0; p < data.length; p += 4) {
      if (data[p+3] <= 15) transparent++;
      if (data[p+3] < 250) continue;
      const y = Math.round(0.2126 * data[p] + 0.7152 * data[p+1] + 0.0722 * data[p+2]);
      hist[y]++; opaque++;
    }
    if (opaque < 100 || transparent < info.width * info.height * 0.01) return result("insufficient_isolated_foreground");
    let cumulative = 0, median = 0;
    for (let i = 0; i < 256; i++) { cumulative += hist[i]; if (cumulative >= opaque / 2) { median = i; break; } }
    // Mild exposure lift only for dark products. Preserve hue, alpha and highlights.
    const strength = Math.max(0, Math.min(0.12, (115 - median) / 500));
    if (strength < 0.015) return result("lighting_already_sufficient", { median_luminance: median });
    let changed = 0;
    for (let p = 0; p < data.length; p += 4) {
      if (data[p+3] <= 15) continue;
      const peak = Math.max(data[p], data[p+1], data[p+2]);
      const gain = 1 + strength * (1 - peak / 255) * (data[p+3] / 255);
      let modified = false;
      for (let c = 0; c < 3; c++) {
        const v = Math.min(255, Math.round(data[p+c] * gain));
        if (v !== data[p+c]) modified = true;
        data[p+c] = v;
      }
      if (modified) changed++;
    }
    if (!changed) return result("no_adjustment_needed");
    const output = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
    if (output.length > MAX_BYTES) return result("output_too_large");
    return result("conservative_lighting_enhanced", { processed: true, width: info.width, height: info.height, median_luminance: median, lighting_strength: strength, adjusted_pixels: changed, alpha_adjusted: false, rgb_adjusted: true }, output);
  } catch {
    return result("enhancement_failed");
  }
}

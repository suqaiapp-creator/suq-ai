
import "server-only";
import sharp from "sharp";

export const PRODUCT_IMAGE_PROCESSOR_VERSION = "1.4.0";

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_PIXELS = 25000000;
const WORK_SIZE = 1200;

// =========================================================
// PIXEL HELPERS
// =========================================================

function pixelStats(data, i) {
  const p = i * 4;

  const r = data[p];
  const g = data[p + 1];
  const b = data[p + 2];

  return {
    lo: Math.min(r, g, b),
    hi: Math.max(r, g, b),
    spread: Math.max(r, g, b) - Math.min(r, g, b),
    alpha: data[p + 3],
  };
}

function neighbours(i, w, h, callback) {
  const x = i % w;
  const y = Math.floor(i / w);

  if (x > 0) callback(i - 1);
  if (x < w - 1) callback(i + 1);
  if (y > 0) callback(i - w);
  if (y < h - 1) callback(i + w);
}

// =========================================================
// INTERNAL WHITE GAPS
// =========================================================

function inspectInternalWhiteGaps(data, w, h) {
  const n = w * h;
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);

  let removed = 0;
  let accepted = 0;
  let rejected = 0;

  const maxRegion = Math.floor(n * 0.035);
  const maxTotal = Math.floor(n * 0.06);
  const minRegion = 8;

  function isWhite(i) {
    const p = pixelStats(data, i);

    return (
      p.alpha >= 245 &&
      p.lo >= 247 &&
      p.spread <= 8
    );
  }

  for (let seed = 0; seed < n; seed++) {
    if (visited[seed] || !isWhite(seed)) continue;

    let head = 0;
    let tail = 1;

    let boundary = 0;
    let darkBoundary = 0;
    let transparentBoundary = 0;
    let touchesBorder = false;

    queue[0] = seed;
    visited[seed] = 1;

    while (head < tail) {
      const i = queue[head++];
      const x = i % w;
      const y = Math.floor(i / w);

      if (
        x === 0 ||
        y === 0 ||
        x === w - 1 ||
        y === h - 1
      ) {
        touchesBorder = true;
      }

      neighbours(i, w, h, (j) => {
        if (isWhite(j)) {
          if (!visited[j]) {
            visited[j] = 1;
            queue[tail++] = j;
          }
          return;
        }

        const p = pixelStats(data, j);

        boundary++;

        if (p.alpha <= 15) {
          transparentBoundary++;
        } else if (
          p.alpha >= 200 &&
          p.hi <= 155
        ) {
          darkBoundary++;
        }
      });
    }

    const darkRatio =
      boundary > 0
        ? darkBoundary / boundary
        : 0;

    const safe =
      !touchesBorder &&
      transparentBoundary === 0 &&
      tail >= minRegion &&
      tail <= maxRegion &&
      removed + tail <= maxTotal &&
      darkRatio >= 0.85;

    if (!safe) {
      rejected++;
      continue;
    }

    // Experimental candidates only.
    // Do not erase enclosed white product details automatically.
    accepted++;
  }

  return {
    removed,
    accepted,
    rejected,
  };
}

// =========================================================
// CONSERVATIVE EDGE REFINEMENT
// =========================================================

function refineWhiteEdges(data, w, h) {
  const n = w * h;
  const alpha = new Uint8Array(n);

  let softened = 0;
  let haloReduced = 0;

  for (let i = 0; i < n; i++) {
    alpha[i] = data[i * 4 + 3];
  }

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const p = i * 4;

      const current = pixelStats(data, i);

      if (
        current.alpha <= 15 ||
        current.lo < 225 ||
        current.spread > 15
      ) {
        continue;
      }

      let clear = 0;
      let dark = 0;

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;

          const j = (y + dy) * w + x + dx;
          const near = pixelStats(data, j);

          if (alpha[j] <= 15) {
            clear++;
          } else if (
            alpha[j] >= 220 &&
            near.hi <= 170
          ) {
            dark++;
          }
        }
      }

      if (clear < 3 || dark < 1) continue;

      const brightness = Math.max(
        0,
        Math.min(1, (current.lo - 225) / 30)
      );

      const strength =
        clear >= 5 && dark >= 2
          ? 0.7
          : 0.35;

      const factor = Math.max(
        0.3,
        1 - strength * brightness
      );

      const nextAlpha = Math.round(
        current.alpha * factor
      );

      if (nextAlpha < current.alpha) {
        data[p + 3] = nextAlpha;
        softened++;

        if (current.lo >= 240) {
          haloReduced++;
        }
      }
    }
  }

  return {
    softened,
    haloReduced,
  };
}

// =========================================================
// PRODUCT IMAGE PROCESSOR
// =========================================================

export async function processProductImage(
  buffer,
  { removeWhiteBackground = false } = {}
) {
  if (
    !Buffer.isBuffer(buffer) ||
    !buffer.length ||
    buffer.length > MAX_BYTES
  ) {
    throw new Error("ملف صورة المنتج غير صالح");
  }

  if (typeof removeWhiteBackground !== "boolean") {
    throw new Error("إعداد معالجة الصورة غير صالح");
  }

  const input = sharp(buffer, {
    limitInputPixels: MAX_PIXELS,
    failOn: "error",
  });

  const meta = await input.metadata();

  if (
    !["jpeg", "png", "webp"].includes(meta.format) ||
    !meta.width ||
    !meta.height ||
    meta.width * meta.height > MAX_PIXELS ||
    (meta.pages ?? 1) > 1
  ) {
    throw new Error(
      "صيغة أو أبعاد صورة المنتج غير مدعومة"
    );
  }

  const lowResolution =
    Math.min(meta.width, meta.height) < 600;

  const quality = {
    source_width: meta.width,
    source_height: meta.height,
    low_resolution: lowResolution,
    quality_warning: lowResolution
      ? "low_resolution_source"
      : null,
  };

  const fallback = (reason) => ({
    buffer,
    metadata: {
      processor_version: PRODUCT_IMAGE_PROCESSOR_VERSION,
      processed: false,
      reason,
      ...quality,
      original_preserved: true,
      openai_used: false,
      runway_used: false,
    },
  });

  const { data, info } = await input
    .rotate()
    .resize({
      width: WORK_SIZE,
      height: WORK_SIZE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({
      resolveWithObject: true,
    });

  const {
    width: w,
    height: h,
    channels,
  } = info;

  if (
    channels !== 4 ||
    w < 16 ||
    h < 16
  ) {
    return fallback("unsupported_working_image");
  }

  const n = w * h;

  let transparent = 0;

  for (let i = 0; i < n; i++) {
    if (data[i * 4 + 3] < 16) {
      transparent++;
    }
  }

  let removed = 0;
  let noiseRemoved = 0;
  let isolatedRemoved = 0;
  let softened = 0;
  let haloReduced = 0;

  let internalRemoved = 0;
  let internalCandidates = 0;
  let internalRejected = 0;

  // =======================================================
  // WHITE BACKGROUND REMOVAL
  // =======================================================

  if (transparent < n * 0.01) {
    if (!removeWhiteBackground) {
      return fallback("background_removal_disabled");
    }

    const white = (i) => {
      const p = pixelStats(data, i);

      return (
        p.lo >= 242 &&
        p.spread <= 12 &&
        p.alpha >= 250
      );
    };

    if (
      ![0, w - 1, (h - 1) * w, n - 1]
        .every(white)
    ) {
      return fallback("non_white_corners");
    }

    let border = 0;
    let whiteBorder = 0;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (
          x === 0 ||
          y === 0 ||
          x === w - 1 ||
          y === h - 1
        ) {
          border++;

          if (white(y * w + x)) {
            whiteBorder++;
          }
        }
      }
    }

    if (whiteBorder / border < 0.95) {
      return fallback("complex_border");
    }

    const seen = new Uint8Array(n);
    const queue = new Int32Array(n);

    let head = 0;
    let tail = 0;

    function add(i) {
      if (!seen[i] && white(i)) {
        seen[i] = 1;
        queue[tail++] = i;
      }
    }

    for (let x = 0; x < w; x++) {
      add(x);
      add((h - 1) * w + x);
    }

    for (let y = 0; y < h; y++) {
      add(y * w);
      add(y * w + w - 1);
    }

    while (head < tail) {
      const i = queue[head++];

      neighbours(i, w, h, add);
    }

    if (
      tail / n < 0.12 ||
      tail / n > 0.85
    ) {
      return fallback("uncertain_foreground_area");
    }

    for (let i = 0; i < tail; i++) {
      data[queue[i] * 4 + 3] = 0;
    }

    removed = tail;

    // =====================================================
    // BORDER NOISE
    // =====================================================

    const visited = new Uint8Array(n);

    const maxDepth = Math.max(
      2,
      Math.min(
        8,
        Math.ceil(Math.min(w, h) * 0.006)
      )
    );

    const maxNoise = Math.max(
      4,
      Math.floor(n * 0.0003)
    );

    const maxSpan = Math.max(
      8,
      Math.ceil(Math.min(w, h) * 0.02)
    );

    function inspectEdge(seed) {
      if (
        visited[seed] ||
        data[seed * 4 + 3] <= 15
      ) {
        return true;
      }

      let start = 0;
      let end = 0;
      let safe = true;

      let minX = w;
      let maxX = -1;
      let minY = h;
      let maxY = -1;

      visited[seed] = 1;
      queue[end++] = seed;

      function push(i) {
        if (
          !visited[i] &&
          data[i * 4 + 3] > 15
        ) {
          visited[i] = 1;
          queue[end++] = i;
        }
      }

      while (start < end) {
        const i = queue[start++];
        const x = i % w;
        const y = Math.floor(i / w);

        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);

        if (
          maxX - minX + 1 > maxSpan ||
          maxY - minY + 1 > maxSpan ||
          Math.min(
            x, y, w - 1 - x, h - 1 - y
          ) > maxDepth ||
          end + noiseRemoved > maxNoise
        ) {
          safe = false;
          break;
        }

        neighbours(i, w, h, push);
      }

      if (
        !safe ||
        end + noiseRemoved > maxNoise
      ) {
        return false;
      }

      for (let j = 0; j < end; j++) {
        data[queue[j] * 4 + 3] = 0;
      }

      noiseRemoved += end;

      return true;
    }

    for (let x = 0; x < w; x++) {
      if (
        !inspectEdge(x) ||
        !inspectEdge((h - 1) * w + x)
      ) {
        return fallback("foreground_touches_border");
      }
    }

    for (let y = 0; y < h; y++) {
      if (
        !inspectEdge(y * w) ||
        !inspectEdge(y * w + w - 1)
      ) {
        return fallback("foreground_touches_border");
      }
    }

    removed += noiseRemoved;

    // =====================================================
    // ISOLATED SMALL COMPONENTS
    // =====================================================

    visited.fill(0);

    const tinyLimit = Math.max(
      2,
      Math.min(24, Math.floor(n * 0.00002))
    );

    const totalLimit = Math.max(
      4,
      Math.min(96, Math.floor(n * 0.00008))
    );

    for (let seed = 0; seed < n; seed++) {
      if (
        visited[seed] ||
        data[seed * 4 + 3] <= 15
      ) {
        continue;
      }

      let start = 0;
      let end = 1;

      let minX = w;
      let maxX = -1;
      let minY = h;
      let maxY = -1;

      queue[0] = seed;
      visited[seed] = 1;

      while (start < end) {
        const i = queue[start++];
        const x = i % w;
        const y = Math.floor(i / w);

        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            const yy = y + dy;

            if (
              xx < 0 ||
              xx >= w ||
              yy < 0 ||
              yy >= h
            ) {
              continue;
            }

            const j = yy * w + xx;

            if (
              !visited[j] &&
              data[j * 4 + 3] > 15
            ) {
              visited[j] = 1;
              queue[end++] = j;
            }
          }
        }
      }

      if (
        end <= tinyLimit &&
        maxX - minX <= 5 &&
        maxY - minY <= 5 &&
        isolatedRemoved + end <= totalLimit
      ) {
        for (let j = 0; j < end; j++) {
          data[queue[j] * 4 + 3] = 0;
        }

        isolatedRemoved += end;
      }
    }

    removed += isolatedRemoved;

    // =====================================================
    // EXISTING SAFE EDGE SOFTENING
    // =====================================================

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const p = i * 4;

        if (data[p + 3] < 250) continue;

        const current = pixelStats(data, i);

        if (
          current.lo < 220 ||
          current.spread > 15
        ) {
          continue;
        }

        const adjacent =
          seen[i - 1] +
          seen[i + 1] +
          seen[i - w] +
          seen[i + w];

        if (adjacent < 2) continue;

        const factor = Math.max(
          0.45,
          1 - 0.55 * (current.lo - 220) / 35
        );

        const alpha = Math.round(
          data[p + 3] * factor
        );

        if (alpha < data[p + 3]) {
          data[p + 3] = alpha;
          softened++;
        }
      }
    }

    // =====================================================
    // NEW INTERNAL GAP INSPECTION
    // =====================================================

    const gaps = inspectInternalWhiteGaps(
      data, w, h
    );

    internalRemoved = gaps.removed;
    internalCandidates = gaps.accepted;
    internalRejected = gaps.rejected;

    removed += internalRemoved;

    // =====================================================
    // NEW EDGE REFINEMENT
    // =====================================================

    const refinement = refineWhiteEdges(
      data, w, h
    );

    softened += refinement.softened;
    haloReduced = refinement.haloReduced;
  }

  // =======================================================
  // PRODUCT BOUNDS
  // =======================================================

  let left = w;
  let top = h;
  let right = -1;
  let bottom = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (
        data[(y * w + x) * 4 + 3] > 15
      ) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }

  if (
    right < left ||
    bottom < top
  ) {
    return fallback("empty_foreground");
  }

  if (
    removed &&
    (
      left === 0 ||
      top === 0 ||
      right === w - 1 ||
      bottom === h - 1
    )
  ) {
    return fallback("foreground_touches_border");
  }

  const cw = right - left + 1;
  const ch = bottom - top + 1;

  const pad = Math.max(
    2,
    Math.round(Math.max(cw, ch) * 0.035)
  );

  // =======================================================
  // CROP AND TRANSPARENT PADDING
  // =======================================================

  const cropped = await sharp(data, {
    raw: {
      width: w,
      height: h,
      channels: 4,
    },
  })
    .extract({
      left,
      top,
      width: cw,
      height: ch,
    })
    .png()
    .toBuffer();

  const output = await sharp(cropped)
    .extend({
      top: pad,
      bottom: pad,
      left: pad,
      right: pad,
      background: {
        r: 0,
        g: 0,
        b: 0,
        alpha: 0,
      },
    })
    .png()
    .toBuffer();

  if (output.length > MAX_BYTES) {
    return fallback("output_too_large");
  }

  // =======================================================
  // RESULT
  // =======================================================

  return {
    buffer: output,

    metadata: {
      processor_version:
        PRODUCT_IMAGE_PROCESSOR_VERSION,

      processed: true,

      reason: removed
        ? "white_background_candidate"
        : "transparent_image_trimmed",

      requires_visual_review:
        Boolean(removed) || lowResolution,

      removed_pixels: removed,

      edge_noise_removed_pixels:
        noiseRemoved,

      isolated_noise_removed_pixels:
        isolatedRemoved,

      softened_edge_pixels:
        softened,

      white_halo_reduced_pixels:
        haloReduced,

      internal_white_gap_candidates:
        internalCandidates,

      internal_white_gap_rejected:
        internalRejected,

      internal_white_gap_removed_pixels:
        internalRemoved,

      internal_gap_removal_enabled: false,

      edge_refinement_version: "1.0.0",

      working_width: w,
      working_height: h,

      cropped_width: cw,
      cropped_height: ch,

      output_width: cw + pad * 2,
      output_height: ch + pad * 2,

      transparent_padding: pad,

      ...quality,

      original_preserved: true,

      openai_used: false,
      runway_used: false,
      points_charged: 0,
      ai_provider_cost_usd: 0,
    },
  };
}

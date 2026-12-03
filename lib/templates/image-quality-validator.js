
import "server-only";

import sharp from "sharp";

import {
  BACKGROUND_REMOVAL_CONFIG,
} from "./background-removal-config";

export const IMAGE_QUALITY_VALIDATOR_VERSION =
  "1.0.0";

const CONFIG = BACKGROUND_REMOVAL_CONFIG;

const QUALITY_LIMITS = Object.freeze({
  minForegroundRatio: 0.015,
  maxForegroundRatio: 0.97,
  minTransparentRatio: 0.01,
  maxPartialAlphaRatio: 0.45,
  minProductWidth: 32,
  minProductHeight: 32,
  lowResolutionThreshold: 500,
  borderWarningRatio: 0.25,
});

// =========================================================
// RESULT
// =========================================================

function createResult({
  passed = false,
  errors = [],
  warnings = [],
  metrics = {},
} = {}) {
  return {
    validator_version:
      IMAGE_QUALITY_VALIDATOR_VERSION,

    passed,

    status: passed
      ? warnings.length > 0
        ? "review_required"
        : "passed"
      : "rejected",

    errors,
    warnings,
    metrics,

    requires_visual_review: true,

    commercial_approved: false,

    original_preserved: true,

    openai_used: false,

    runway_used: false,

    points_charged: 0,

    ai_provider_cost_usd: 0,
  };
}

// =========================================================
// VALIDATE BUFFER
// =========================================================

function validateBuffer(buffer) {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0
  ) {
    throw new Error(
      "INVALID_IMAGE_BUFFER"
    );
  }

  if (
    buffer.length >
    CONFIG.limits.maxImageBytes
  ) {
    throw new Error(
      "IMAGE_TOO_LARGE"
    );
  }
}

// =========================================================
// INSPECT TRANSPARENCY
// =========================================================

async function inspectTransparency(buffer) {
  const image = await sharp(buffer, {
    limitInputPixels:
      CONFIG.limits.maxImagePixels,

    failOn: "error",
  })
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({
      resolveWithObject: true,
    });

  const {
    width,
    height,
    channels,
  } = image.info;

  if (
    !width ||
    !height ||
    channels !== 4
  ) {
    throw new Error(
      "INVALID_IMAGE_DIMENSIONS"
    );
  }

  const pixelCount = width * height;

  let transparentPixels = 0;
  let foregroundPixels = 0;
  let partialPixels = 0;

  let borderPixels = 0;
  let borderForegroundPixels = 0;

  let minX = width;
  let minY = height;

  let maxX = -1;
  let maxY = -1;

  for (
    let y = 0;
    y < height;
    y++
  ) {
    for (
      let x = 0;
      x < width;
      x++
    ) {
      const index =
        (y * width + x) * 4;

      const alpha =
        image.data[index + 3];

      if (alpha <= 15) {
        transparentPixels++;
      } else if (alpha >= 240) {
        foregroundPixels++;
      } else {
        partialPixels++;
      }

      if (alpha >= 128) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);

        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }

      const isBorder =
        x === 0 ||
        y === 0 ||
        x === width - 1 ||
        y === height - 1;

      if (isBorder) {
        borderPixels++;

        if (alpha >= 128) {
          borderForegroundPixels++;
        }
      }
    }
  }

  const productWidth =
    maxX >= minX
      ? maxX - minX + 1
      : 0;

  const productHeight =
    maxY >= minY
      ? maxY - minY + 1
      : 0;

  return {
    width,
    height,

    total_pixels:
      pixelCount,

    transparent_pixels:
      transparentPixels,

    foreground_pixels:
      foregroundPixels,

    partial_alpha_pixels:
      partialPixels,

    transparent_ratio:
      transparentPixels / pixelCount,

    foreground_ratio:
      foregroundPixels / pixelCount,

    partial_alpha_ratio:
      partialPixels / pixelCount,

    border_foreground_ratio:
      borderPixels > 0
        ? borderForegroundPixels /
          borderPixels
        : 0,

    product_bounds: {
      x: productWidth > 0
        ? minX
        : null,

      y: productHeight > 0
        ? minY
        : null,

      width: productWidth,

      height: productHeight,
    },
  };
}

// =========================================================
// QUALITY VALIDATION
// =========================================================

export async function validateProductImageQuality(
  buffer
) {
  const startedAt = Date.now();

  try {
    validateBuffer(buffer);

    const metadata =
      await sharp(buffer, {
        limitInputPixels:
          CONFIG.limits.maxImagePixels,

        failOn: "error",
      }).metadata();

    const errors = [];
    const warnings = [];

    if (metadata.format !== "png") {
      errors.push(
        "OUTPUT_FORMAT_NOT_PNG"
      );
    }

    if (!metadata.hasAlpha) {
      errors.push(
        "ALPHA_CHANNEL_MISSING"
      );
    }

    if ((metadata.pages || 1) > 1) {
      errors.push(
        "ANIMATED_IMAGE_NOT_SUPPORTED"
      );
    }

    if (errors.length > 0) {
      return createResult({
        errors,
        metrics: {
          validation_ms:
            Date.now() - startedAt,
        },
      });
    }

    const metrics =
      await inspectTransparency(buffer);

    if (
      metrics.foreground_ratio <
      QUALITY_LIMITS.minForegroundRatio
    ) {
      errors.push(
        "FOREGROUND_TOO_SMALL"
      );
    }

    if (
      metrics.foreground_ratio >
      QUALITY_LIMITS.maxForegroundRatio
    ) {
      errors.push(
        "BACKGROUND_NOT_REMOVED"
      );
    }

    if (
      metrics.transparent_ratio <
      QUALITY_LIMITS.minTransparentRatio
    ) {
      errors.push(
        "INSUFFICIENT_TRANSPARENCY"
      );
    }

    if (
      metrics.product_bounds.width <
        QUALITY_LIMITS.minProductWidth ||

      metrics.product_bounds.height <
        QUALITY_LIMITS.minProductHeight
    ) {
      errors.push(
        "PRODUCT_BOUNDS_TOO_SMALL"
      );
    }

    if (
      metrics.partial_alpha_ratio >
      QUALITY_LIMITS.maxPartialAlphaRatio
    ) {
      warnings.push(
        "EXCESSIVE_PARTIAL_TRANSPARENCY"
      );
    }

    if (
      metrics.border_foreground_ratio >
      QUALITY_LIMITS.borderWarningRatio
    ) {
      warnings.push(
        "PRODUCT_TOUCHES_IMAGE_BORDER"
      );
    }

    if (
      Math.min(
        metrics.width,
        metrics.height
      ) <
      QUALITY_LIMITS.lowResolutionThreshold
    ) {
      warnings.push(
        "LOW_RESOLUTION_IMAGE"
      );
    }

    return createResult({
      passed: errors.length === 0,

      errors,

      warnings,

      metrics: {
        ...metrics,

        image_bytes:
          buffer.length,

        validation_ms:
          Date.now() - startedAt,
      },
    });
  } catch {
    return createResult({
      passed: false,

      errors: [
        "IMAGE_QUALITY_VALIDATION_FAILED",
      ],

      metrics: {
        validation_ms:
          Date.now() - startedAt,
      },
    });
  }
}

// =========================================================
// SAFE RESULT SELECTION
// =========================================================

export async function selectValidatedProductImage({
  originalBuffer,
  processedBuffer,
} = {}) {
  validateBuffer(originalBuffer);

  const quality =
    await validateProductImageQuality(
      processedBuffer
    );

  if (quality.passed !== true) {
    return {
      buffer: Buffer.from(
        originalBuffer
      ),

      metadata: {
        processed: false,

        fallback_used: true,

        reason:
          "QUALITY_VALIDATION_REJECTED",

        original_preserved: true,

        quality,
      },
    };
  }

  return {
    buffer: Buffer.from(
      processedBuffer
    ),

    metadata: {
      processed: true,

      fallback_used: false,

      reason:
        "QUALITY_VALIDATION_PASSED",

      original_preserved: true,

      requires_visual_review: true,

      quality,
    },
  };
}

// =========================================================
// VALIDATOR STATUS
// =========================================================

export function getImageQualityValidatorStatus() {
  return {
    validator_version:
      IMAGE_QUALITY_VALIDATOR_VERSION,

    available: true,

    experimental: true,

    commercial_approved: false,

    limits: {
      ...QUALITY_LIMITS,
    },

    requires_visual_review: true,

    openai_used: false,

    runway_used: false,

    points_charged: 0,
  };
}

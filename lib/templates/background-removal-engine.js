
import "server-only";

import sharp from "sharp";

import {
  BACKGROUND_REMOVAL_CONFIG,
} from "./background-removal-config";

import {
  loadBackgroundRemovalModel,
} from "./background-removal-loader";

export const BACKGROUND_REMOVAL_ENGINE_VERSION =
  "1.0.0";

const CONFIG = BACKGROUND_REMOVAL_CONFIG;

const ALLOWED_FORMATS = new Set([
  "jpeg",
  "png",
  "webp",
]);

let sessionPromise = null;
let activeJobs = 0;

// =========================================================
// ONNX SESSION
// =========================================================

async function createModelSession() {
  const ort = await import("onnxruntime-node");

  const model =
    await loadBackgroundRemovalModel();

  const session =
    await ort.InferenceSession.create(
      new Uint8Array(model.buffer),
      {
        executionProviders: ["cpu"],
        graphOptimizationLevel: "all",
        intraOpNumThreads: 1,
        interOpNumThreads: 1,
      }
    );

  if (
    session.inputNames.length !== 1 ||
    session.outputNames.length === 0
  ) {
    await session.release();

    throw new Error(
      "INVALID_MODEL_INTERFACE"
    );
  }

  return {
    ort,
    session,
    modelMetadata: model.metadata,
  };
}

async function getModelSession() {
  if (!sessionPromise) {
    sessionPromise =
      createModelSession().catch(
        (error) => {
          sessionPromise = null;
          throw error;
        }
      );
  }

  return sessionPromise;
}

// =========================================================
// IMAGE VALIDATION
// =========================================================

async function validateImage(buffer) {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0
  ) {
    throw new Error("INVALID_IMAGE_BUFFER");
  }

  if (
    buffer.length >
    CONFIG.limits.maxImageBytes
  ) {
    throw new Error("IMAGE_TOO_LARGE");
  }

  const metadata = await sharp(buffer, {
    limitInputPixels:
      CONFIG.limits.maxImagePixels,

    failOn: "error",
  }).metadata();

  if (
    !ALLOWED_FORMATS.has(metadata.format)
  ) {
    throw new Error(
      "UNSUPPORTED_IMAGE_FORMAT"
    );
  }

  if (
    !metadata.width ||
    !metadata.height ||
    metadata.width * metadata.height >
      CONFIG.limits.maxImagePixels
  ) {
    throw new Error(
      "INVALID_IMAGE_DIMENSIONS"
    );
  }

  if ((metadata.pages || 1) > 1) {
    throw new Error(
      "ANIMATED_IMAGE_NOT_SUPPORTED"
    );
  }

  return metadata;
}

// =========================================================
// IMAGE PREPARATION
// =========================================================

async function prepareImage(buffer) {
  const result = await sharp(buffer, {
    limitInputPixels:
      CONFIG.limits.maxImagePixels,
  })
    .rotate()
    .resize({
      width:
        CONFIG.limits.maxProcessingDimension,

      height:
        CONFIG.limits.maxProcessingDimension,

      fit: "inside",
      withoutEnlargement: true,
    })
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({
      resolveWithObject: true,
    });

  if (result.info.channels !== 4) {
    throw new Error(
      "INVALID_PREPARED_IMAGE"
    );
  }

  return result;
}

// =========================================================
// MODEL INPUT
// =========================================================

async function createInputTensor(
  ort,
  prepared
) {
  const width = CONFIG.model.inputWidth;
  const height = CONFIG.model.inputHeight;

  const pixelCount = width * height;

  const rgb = await sharp(
    prepared.data,
    {
      raw: {
        width: prepared.info.width,
        height: prepared.info.height,
        channels: 4,
      },
    }
  )
    .removeAlpha()
    .resize(width, height, {
      fit: "fill",
    })
    .raw()
    .toBuffer();

  const tensorData =
    new Float32Array(pixelCount * 3);

  const means = [
    0.485,
    0.456,
    0.406,
  ];

  const deviations = [
    0.229,
    0.224,
    0.225,
  ];

  let maximum = 0;

  for (
    let index = 0;
    index < rgb.length;
    index++
  ) {
    maximum = Math.max(
      maximum,
      rgb[index]
    );
  }

  if (maximum <= 0) {
    throw new Error(
      "EMPTY_MODEL_INPUT"
    );
  }

  for (
    let index = 0;
    index < pixelCount;
    index++
  ) {
    for (
      let channel = 0;
      channel < 3;
      channel++
    ) {
      const value =
        rgb[index * 3 + channel] /
        maximum;

      tensorData[
        channel * pixelCount + index
      ] =
        (value - means[channel]) /
        deviations[channel];
    }
  }

  return new ort.Tensor(
    "float32",
    tensorData,
    [1, 3, height, width]
  );
}

// =========================================================
// OUTPUT MASK
// =========================================================

function createMask(output) {
  if (
    !output ||
    !output.data ||
    !Array.isArray(output.dims)
  ) {
    throw new Error(
      "INVALID_MODEL_OUTPUT"
    );
  }

  const dimensions = output.dims;

  if (
    dimensions.length !== 4 ||
    dimensions[0] !== 1 ||
    dimensions[1] !== 1
  ) {
    throw new Error(
      "INVALID_MASK_DIMENSIONS"
    );
  }

  const height = dimensions[2];
  const width = dimensions[3];

  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width > 1024 ||
    height > 1024
  ) {
    throw new Error(
      "INVALID_MASK_SIZE"
    );
  }

  const pixelCount = width * height;

  if (
    output.data.length !== pixelCount
  ) {
    throw new Error(
      "INVALID_MASK_DATA"
    );
  }

  let minimum = Infinity;
  let maximum = -Infinity;

  for (
    let index = 0;
    index < pixelCount;
    index++
  ) {
    const value = Number(
      output.data[index]
    );

    if (!Number.isFinite(value)) {
      throw new Error(
        "INVALID_MASK_VALUE"
      );
    }

    minimum = Math.min(
      minimum,
      value
    );

    maximum = Math.max(
      maximum,
      value
    );
  }

  const range = maximum - minimum;

  if (range < 0.000001) {
    throw new Error(
      "EMPTY_SEGMENTATION_MASK"
    );
  }

  const mask = Buffer.alloc(
    pixelCount
  );

  for (
    let index = 0;
    index < pixelCount;
    index++
  ) {
    const normalized =
      (
        Number(output.data[index]) -
        minimum
      ) / range;

    mask[index] = Math.max(
      0,
      Math.min(
        255,
        Math.round(normalized * 255)
      )
    );
  }

  return {
    buffer: mask,
    width,
    height,
  };
}

// =========================================================
// APPLY TRANSPARENCY
// =========================================================

async function applyMask(
  prepared,
  mask
) {
  const width = prepared.info.width;
  const height = prepared.info.height;

  const resizedMask = await sharp(
    mask.buffer,
    {
      raw: {
        width: mask.width,
        height: mask.height,
        channels: 1,
      },
    }
  )
    .resize(width, height, {
      fit: "fill",
    })
    .greyscale()
    .raw()
    .toBuffer();

  if (
    resizedMask.length !==
    width * height
  ) {
    throw new Error(
      "INVALID_RESIZED_MASK"
    );
  }

  const rgba = Buffer.from(
    prepared.data
  );

  let transparentPixels = 0;
  let foregroundPixels = 0;
  let partialPixels = 0;

  const pixelCount = width * height;

  for (
    let index = 0;
    index < pixelCount;
    index++
  ) {
    const alphaIndex =
      index * 4 + 3;

    const originalAlpha =
      rgba[alphaIndex];

    const maskAlpha =
      resizedMask[index];

    const finalAlpha = Math.round(
      originalAlpha *
        maskAlpha /
        255
    );

    rgba[alphaIndex] = finalAlpha;

    if (finalAlpha <= 15) {
      transparentPixels++;
    } else if (finalAlpha >= 240) {
      foregroundPixels++;
    } else {
      partialPixels++;
    }
  }

  const foregroundRatio =
    foregroundPixels / pixelCount;

  const transparentRatio =
    transparentPixels / pixelCount;

  if (
    foregroundRatio < 0.01 ||
    transparentRatio < 0.01
  ) {
    throw new Error(
      "SEGMENTATION_QUALITY_REJECTED"
    );
  }

  const buffer = await sharp(
    rgba,
    {
      raw: {
        width,
        height,
        channels: 4,
      },
    }
  )
    .png()
    .toBuffer();

  if (
    buffer.length >
    CONFIG.limits.maxImageBytes
  ) {
    throw new Error(
      "OUTPUT_IMAGE_TOO_LARGE"
    );
  }

  return {
    buffer,

    metadata: {
      width,
      height,

      transparent_pixels:
        transparentPixels,

      foreground_pixels:
        foregroundPixels,

      partial_pixels:
        partialPixels,

      foreground_ratio:
        foregroundRatio,

      transparent_ratio:
        transparentRatio,

      output_format: "png",
    },
  };
}

// =========================================================
// SAFE FALLBACK
// =========================================================

function fallback(
  buffer,
  reason,
  startedAt,
  extra = {}
) {
  return {
    buffer: Buffer.isBuffer(buffer)
      ? Buffer.from(buffer)
      : null,

    metadata: {
      engine_version:
        BACKGROUND_REMOVAL_ENGINE_VERSION,

      ...extra,

      processed: false,

      reason,

      original_preserved: true,

      fallback_used: true,

      requires_visual_review: true,

      experimental: true,

      commercial_approved: false,

      processing_ms:
        Date.now() - startedAt,

      openai_used: false,

      runway_used: false,

      points_charged: 0,

      ai_provider_cost_usd: 0,

      final_ad_created: false,
    },
  };
}

// =========================================================
// MAIN ENGINE
// =========================================================

export async function removeProductBackground(
  buffer,
  options = {}
) {
  const startedAt = Date.now();

  let jobStarted = false;
  let modelExecuted = false;

  try {
    const source =
      await validateImage(buffer);

    if (
      CONFIG.enabled !== true
    ) {
      return fallback(
        buffer,
        "engine_disabled",
        startedAt
      );
    }

    if (
      CONFIG.experimental !== true ||
      options.experimental !== true
    ) {
      return fallback(
        buffer,
        "experimental_mode_required",
        startedAt
      );
    }

    if (
      CONFIG.adminOnly === true &&
      options.isSuperAdmin !== true
    ) {
      return fallback(
        buffer,
        "super_admin_required",
        startedAt
      );
    }

    if (
      options.templateStatus !== "draft"
    ) {
      return fallback(
        buffer,
        "draft_template_required",
        startedAt
      );
    }

    if (
      activeJobs >=
      CONFIG.limits.maxConcurrentJobs
    ) {
      return fallback(
        buffer,
        "engine_busy",
        startedAt
      );
    }

    activeJobs++;
    jobStarted = true;

    const prepared =
      await prepareImage(buffer);

    if (
      CONFIG.processing
        .preserveTransparency === true
    ) {
      for (
        let index = 3;
        index < prepared.data.length;
        index += 4
      ) {
        if (
          prepared.data[index] < 250
        ) {
          return fallback(
            buffer,
            "existing_transparency_preserved",
            startedAt
          );
        }
      }
    }

    const {
      ort,
      session,
      modelMetadata,
    } = await getModelSession();

    const tensor =
      await createInputTensor(
        ort,
        prepared
      );

    let outputs;

    try {
      outputs = await session.run({
        [session.inputNames[0]]:
          tensor,
      });

      modelExecuted = true;

      const output =
        outputs[
          session.outputNames[0]
        ];

      const mask = createMask(output);

      const result = await applyMask(
        prepared,
        mask
      );

      if (
        Date.now() - startedAt >
        CONFIG.limits.targetTimeoutMs
      ) {
        return fallback(
          buffer,
          "processing_time_exceeded",
          startedAt,
          {
            model_executed: true,
          }
        );
      }

      return {
        buffer: result.buffer,

        metadata: {
          ...modelMetadata,
          ...result.metadata,

          engine_version:
            BACKGROUND_REMOVAL_ENGINE_VERSION,

          processed: true,

          reason:
            "experimental_background_removed",

          model_executed: true,

          source_width:
            source.width,

          source_height:
            source.height,

          source_format:
            source.format,

          original_preserved: true,

          fallback_used: false,

          requires_visual_review: true,

          experimental: true,

          commercial_approved: false,

          processing_ms:
            Date.now() - startedAt,

          openai_used: false,

          runway_used: false,

          points_charged: 0,

          ai_provider_cost_usd: 0,

          final_ad_created: false,
        },
      };
    } finally {
      tensor.dispose?.();

      if (outputs) {
        for (
          const output of
          Object.values(outputs)
        ) {
          output?.dispose?.();
        }
      }
    }
  } catch (error) {
    return fallback(
      buffer,
      "background_removal_failed",
      startedAt,
      {
        model_executed:
          modelExecuted,

        error_code:
          String(
            error?.message ||
            "UNKNOWN_ERROR"
          ).slice(0, 300),
      }
    );
  } finally {
    if (jobStarted) {
      activeJobs = Math.max(
        0,
        activeJobs - 1
      );
    }
  }
}

// =========================================================
// ENGINE STATUS
// =========================================================

export function getBackgroundRemovalStatus() {
  return {
    engine_version:
      BACKGROUND_REMOVAL_ENGINE_VERSION,

    enabled:
      CONFIG.enabled === true,

    experimental: true,

    admin_only: true,

    commercial_approved: false,

    model_name:
      CONFIG.model.name,

    execution_provider: "cpu",

    active_jobs: activeJobs,

    max_concurrent_jobs:
      CONFIG.limits.maxConcurrentJobs,

    openai_used: false,

    runway_used: false,

    points_charged: 0,
  };
}

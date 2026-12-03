
import "server-only";

import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import {
  BACKGROUND_REMOVAL_CONFIG,
} from "./background-removal-config";

import {
  verifyBackgroundRemovalModel,
} from "./background-removal-model";

export const BACKGROUND_REMOVAL_LOADER_VERSION =
  "1.0.0";

let cachedModelPromise = null;

async function readVerifiedModel() {
  const config = BACKGROUND_REMOVAL_CONFIG;

  const modelPath = path.join(
    process.cwd(),
    "lib",
    "templates",
    "u2netp.onnx"
  );

  let fileInfo;

  try {
    fileInfo = await stat(modelPath);
  } catch {
    throw new Error("BACKGROUND_MODEL_NOT_FOUND");
  }

  if (!fileInfo.isFile()) {
    throw new Error("INVALID_BACKGROUND_MODEL_FILE");
  }

  if (
    fileInfo.size <= 0 ||
    fileInfo.size > config.limits.maxModelBytes
  ) {
    throw new Error("INVALID_BACKGROUND_MODEL_SIZE");
  }

  if (
    fileInfo.size !== config.model.expectedBytes
  ) {
    throw new Error("MODEL_SIZE_MISMATCH");
  }

  const buffer = await readFile(modelPath);

  const verification =
    verifyBackgroundRemovalModel(buffer);

  if (verification.verified !== true) {
    throw new Error("BACKGROUND_MODEL_NOT_VERIFIED");
  }

  return {
    buffer,

    metadata: {
      ...verification.metadata,

      loader_version:
        BACKGROUND_REMOVAL_LOADER_VERSION,

      model_source: "local_project",

      model_loaded: true,

      model_verified: true,

      model_executed: false,

      engine_enabled: config.enabled === true,

      external_download_used: false,

      original_image_modified: false,

      openai_used: false,

      runway_used: false,

      points_charged: 0,

      ai_provider_cost_usd: 0,

      final_ad_created: false,
    },
  };
}

export async function loadBackgroundRemovalModel() {
  if (!cachedModelPromise) {
    cachedModelPromise = readVerifiedModel().catch(
      (error) => {
        cachedModelPromise = null;
        throw error;
      }
    );
  }

  const result = await cachedModelPromise;

  return {
    buffer: Buffer.from(result.buffer),

    metadata: {
      ...result.metadata,
    },
  };
}

export async function inspectBackgroundRemovalModel() {
  const result =
    await loadBackgroundRemovalModel();

  return {
    ...result.metadata,
  };
}

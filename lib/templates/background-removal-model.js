
import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import {
  BACKGROUND_REMOVAL_CONFIG,
} from "./background-removal-config";

export const BACKGROUND_REMOVAL_MODEL_VERSION = "1.0.0";

export function verifyBackgroundRemovalModel(buffer) {
  const config = BACKGROUND_REMOVAL_CONFIG;
  const model = config.model;

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("INVALID_MODEL_BUFFER");
  }

  if (buffer.length > config.limits.maxModelBytes) {
    throw new Error("MODEL_TOO_LARGE");
  }

  if (buffer.length !== model.expectedBytes) {
    throw new Error("MODEL_SIZE_MISMATCH");
  }

  if (!/^[a-f0-9]{64}$/i.test(model.sha256)) {
    throw new Error("INVALID_MODEL_CHECKSUM_CONFIG");
  }

  const actualHash = createHash("sha256")
    .update(buffer)
    .digest();

  const expectedHash = Buffer.from(
    model.sha256,
    "hex"
  );

  if (!timingSafeEqual(actualHash, expectedHash)) {
    throw new Error("MODEL_CHECKSUM_MISMATCH");
  }

  return {
    verified: true,

    metadata: {
      model_loader_version:
        BACKGROUND_REMOVAL_MODEL_VERSION,

      model_name: model.name,

      model_file: model.fileName,

      model_bytes: buffer.length,

      sha256: actualHash.toString("hex"),

      checksum_verified: true,

      execution_provider: model.executionProvider,

      commercial_approved:
        config.commercialApproved === true,

      license_review_required:
        model.licenseReviewRequired === true,

      experimental: true,

      openai_used: false,

      runway_used: false,

      points_charged: 0,
    },
  };
}

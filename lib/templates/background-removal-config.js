
import "server-only";

export const BACKGROUND_REMOVAL_CONFIG_VERSION = "1.0.0";

export const BACKGROUND_REMOVAL_CONFIG = Object.freeze({
  enabled: false,
  experimental: true,
  adminOnly: true,
  commercialApproved: false,

  model: Object.freeze({
    name: "u2netp",
    fileName: "u2netp.onnx",

    source:
      "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",

    sha256:
      "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8",

    expectedBytes: 4574861,

    inputWidth: 320,
    inputHeight: 320,
    inputChannels: 3,

    executionProvider: "cpu",

    licenseReviewRequired: true,
  }),

  limits: Object.freeze({
    maxImageBytes: 20 * 1024 * 1024,
    maxImagePixels: 25000000,
    maxModelBytes: 10 * 1024 * 1024,
    maxProcessingDimension: 1200,
    maxConcurrentJobs: 1,
    targetTimeoutMs: 25000,
  }),

  processing: Object.freeze({
    preserveOriginal: true,
    fallbackToOriginal: true,
    preserveTransparency: true,
    requireVisualReview: true,
    outputFormat: "png",
  }),

  safety: Object.freeze({
    allowPublishedTemplates: false,
    allowExternalImageUpload: false,
    allowOpenAI: false,
    allowRunway: false,
    allowPointsCharge: false,
    allowFinalAdCreation: false,
  }),
});

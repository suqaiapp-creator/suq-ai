/** @type {import('next').NextConfig} */

// Keep experimental model assets out of deployments while the lab is disabled.
const birefnetEnabled = process.env.ZAHLA_BIREFNET_LAB_ENABLED === "1";

const nextConfig = {

  reactStrictMode: true,

  serverExternalPackages: [
    "sharp",
    "@napi-rs/canvas",
    "onnxruntime-node",
  ],

  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/@fontsource/noto-sans-arabic/files/*.woff",
      "./node_modules/@fontsource/noto-sans/files/*.woff",
    ],

    "/api/templates/preview": [
      "./assets/fonts/**/*",
      "./node_modules/@napi-rs/canvas/**/*",
      "./node_modules/@napi-rs/canvas-linux-x64-gnu/**/*",
      "./node_modules/@napi-rs/canvas-linux-x64-musl/**/*",

      "./lib/templates/u2netp.onnx",
      "./node_modules/onnxruntime-node/bin/napi-v3/linux/x64/**/*",
    ],

    "/api/templates/vision-lab": [
      "./lib/templates/u2netp.onnx",
      "./node_modules/onnxruntime-node/bin/napi-v3/linux/x64/**/*",
    ],

    "/api/templates/birefnet-lab": [
      ...(birefnetEnabled ? [
        "./lib/templates/models/birefnet-lite-512/model.onnx",
        "./lib/templates/models/birefnet-lite-512/LICENSE",
      ] : []),
      "./node_modules/onnxruntime-node/bin/napi-v3/linux/x64/**/*",
    ],
  },

  ...(birefnetEnabled ? {} : {
    outputFileTracingExcludes: {
      "/*": ["./lib/templates/models/birefnet-lite-512/**/*"],
    },
  }),

};

module.exports = nextConfig;

/** @type {import('next').NextConfig} */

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
      "./lib/templates/models/birefnet-lite-512/model.onnx",
      "./lib/templates/models/birefnet-lite-512/LICENSE",
      "./node_modules/onnxruntime-node/bin/napi-v3/linux/x64/**/*",
    ],
  },

};

module.exports = nextConfig;

/** @type {import('next').NextConfig} */

const nextConfig = {

  reactStrictMode: true,

  serverExternalPackages: [
    "sharp",
    "@napi-rs/canvas",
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
    ],
  },

};

module.exports = nextConfig;

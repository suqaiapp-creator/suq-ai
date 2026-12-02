/** @type {import('next').NextConfig} */

const nextConfig = {

  reactStrictMode: true,

  serverExternalPackages: [
    "sharp",
  ],

  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/@fontsource/noto-sans-arabic/files/*.woff",
      "./node_modules/@fontsource/noto-sans/files/*.woff",
    ],
  },

};

module.exports = nextConfig;

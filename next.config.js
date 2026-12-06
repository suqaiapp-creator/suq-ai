/** @type {import('next').NextConfig} */

const nextConfig = {

  reactStrictMode: true,

  poweredByHeader: false,

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=(), payment=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Content-Security-Policy",
            value:
              [
                "default-src 'self'",
                "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",   // wasm-unsafe-eval: تشغيل WebAssembly فقط (لا يسمح بـ eval للـJS) — للتعليق الصوتي المحلي
                "worker-src 'self'",
                "style-src 'self' 'unsafe-inline'",
                "img-src 'self' data: blob: https:",
                "media-src 'self' blob: https:",
                "font-src 'self' data:",
                "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://huggingface.co https://*.hf.co",   // تنزيل نماذج الصوت (يُحذف الاثنان الأخيران عند نقل الملفات إلى Supabase Storage)
                "frame-ancestors 'none'",
                "object-src 'none'",
                "base-uri 'self'",
                "form-action 'self'",
              ].join("; "),
          },
        ],
      },
      {
        // صفحة محرك sherpa القديم تُحمَّل داخل iframe من نفس النطاق فقط: نسمح بالتضمين من نفس الأصل لهذا المسار وحده،
        // وبقية الموقع يبقى DENY / frame-ancestors 'none'. القاعدة بعد القاعدة العامة فتتغلب عليها لنفس المفاتيح.
        source: "/tts/frame.html",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
              "worker-src 'self' blob:",
              "style-src 'self' 'unsafe-inline'",
              "connect-src 'self'",
              "img-src 'self' data: blob:",
              "media-src 'self' blob:",
              "frame-ancestors 'self'",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'none'",
            ].join("; "),
          },
        ],
      },
      {
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },

  serverExternalPackages: [
    "sharp",
    "@napi-rs/canvas",
    "onnxruntime-node",
  ],

  outputFileTracingIncludes: {
    "/api/studio/render": [
      "./assets/fonts/**/*",
      "./node_modules/@napi-rs/canvas/**/*",
      "./node_modules/@napi-rs/canvas-linux-x64-gnu/**/*",
      "./node_modules/@napi-rs/canvas-linux-x64-musl/**/*",
      "./lib/templates/u2netp.onnx",
      "./node_modules/onnxruntime-node/bin/napi-v3/linux/x64/**/*",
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

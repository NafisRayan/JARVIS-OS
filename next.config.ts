import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  devIndicators: false,
  poweredByHeader: false,
  compress: true,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
  serverExternalPackages: [
    "@electric-sql/pglite",
    // kokoro-js resolves its voice .bin files via __dirname — bundling breaks
    // the path (C:\ROOT\...); transformers/onnxruntime are native/WASM deps.
    "kokoro-js",
    "@huggingface/transformers",
    "onnxruntime-node",
    // Pi coding agent & Vercel Sandbox run strictly on Node.js server routes.
    "@ai-sdk/harness",
    "@ai-sdk/harness-pi",
    "@ai-sdk/sandbox-vercel",
    "@vercel/sandbox",
    "@earendil-works/pi-coding-agent",
    "ws",
    "playwright-core",
    "playwright",
  ],
  // The TTS worker script is loaded from disk at runtime (not bundled), so it
  // must ship in standalone builds — Next can't trace a dynamic new Worker().
  outputFileTracingIncludes: {
    "/api/tts": ["./src/lib/tts-worker.mjs"],
    "/api/guide": ["./USER_GUIDE.md"],
  },
  // Two UIs: /os (default) and /basic. Old paths keep working.
  async redirects() {
    return [
      { source: "/", destination: "/os", permanent: false },
      { source: "/phantom", destination: "/os", permanent: true },
      { source: "/phantom/settings", destination: "/os#/settings", permanent: true },
      { source: "/settings", destination: "/basic/settings", permanent: true },
      { source: "/data", destination: "/basic/data", permanent: true },
      { source: "/code", destination: "/os#/code", permanent: false },
      { source: "/browser", destination: "/os#/browser", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // Mic is used by voice input; everything else is off.
          { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self), payment=(), usb=()" },
          // Non-script CSP directives only: a script-src policy needs per-request
          // nonces for Next's inline bootstrap scripts and is tracked separately.
          { key: "Content-Security-Policy", value: "base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'self'" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

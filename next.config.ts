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
    // A cached build once came out with old CSS (a new Tailwind class had no
    // style). Builds take longer without the cache but always match the code.
    turbopackFileSystemCacheForBuild: false,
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
  // The app is one page at / with hash views. Older URLs (bookmarks, installed
  // PWAs, OAuth and push links) keep working; browsers carry the hash over.
  // Temporary (307) on purpose: browsers cache permanent ones for good.
  async redirects() {
    const views = ["tools", "chat", "code", "browser", "data", "settings"];
    return [
      ...views.map((view) => ({ source: `/:base(basic|phantom)/${view}`, destination: `/#/${view}`, permanent: false })),
      ...views.map((view) => ({ source: `/${view}`, destination: `/#/${view}`, permanent: false })),
      { source: "/basic", destination: "/#/chat", permanent: false },
      { source: "/:base(os|phantom)", destination: "/", permanent: false },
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
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          // Mic is used by voice input; everything else is off.
          { key: "Permissions-Policy", value: "camera=(self), geolocation=(), microphone=(self), payment=(), usb=()" },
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

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  devIndicators: false,
  serverExternalPackages: [
    "@electric-sql/pglite",
    // kokoro-js resolves its voice .bin files via __dirname — bundling breaks
    // the path (C:\ROOT\...); transformers/onnxruntime are native/WASM deps.
    "kokoro-js",
    "@huggingface/transformers",
    "onnxruntime-node",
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

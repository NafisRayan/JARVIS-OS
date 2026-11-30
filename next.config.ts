import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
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

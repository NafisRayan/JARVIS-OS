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

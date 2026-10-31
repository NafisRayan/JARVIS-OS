import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  devIndicators: false,
  serverExternalPackages: ["@electric-sql/pglite"],
  turbopack: {
    // PGlite writes WAL/checkpoints into data/ on every DB request; without this
    // Turbopack treats them as file changes and reloads the page mid-session.
    watchOptions: { ignored: "data/**" },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

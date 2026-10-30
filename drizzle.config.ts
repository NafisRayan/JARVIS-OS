import { defineConfig, type Config } from "drizzle-kit";

const config: Config = process.env.TURSO_DATABASE_URL
  ? {
      dialect: "turso",
      dbCredentials: {
        url: process.env.TURSO_DATABASE_URL,
        authToken: process.env.TURSO_AUTH_TOKEN ?? "",
      },
      out: "./drizzle",
      schema: "./src/db/schema.ts",
    }
  : {
      dialect: "sqlite",
      dbCredentials: { url: "file:./data/jarvis.db" },
      out: "./drizzle",
      schema: "./src/db/schema.ts",
    };

export default defineConfig(config);

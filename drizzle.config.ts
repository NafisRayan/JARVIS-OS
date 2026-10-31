import { defineConfig, type Config } from "drizzle-kit";

const config: Config = process.env.DATABASE_URL
  ? {
      dialect: "postgresql",
      dbCredentials: { url: process.env.DATABASE_URL },
      out: "./drizzle",
      schema: "./src/db/schema.ts",
    }
  : {
      dialect: "postgresql",
      driver: "pglite",
      dbCredentials: { url: process.env.LOCAL_DB_PATH ?? "./data/pg" },
      out: "./drizzle",
      schema: "./src/db/schema.ts",
    };

export default defineConfig(config);

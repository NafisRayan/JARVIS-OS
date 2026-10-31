import { defineConfig, type Config } from "drizzle-kit";

// drizzle-kit doesn't read .env.local; Next.js does. Load it so `npx drizzle-kit push`
// targets the same DB the app uses (try/catch: file may be absent on fresh clones).
try {
  process.loadEnvFile(".env.local");
} catch {
  // no .env.local — rely on real env vars
}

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

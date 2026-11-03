import { defineConfig, type Config } from "drizzle-kit";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

// drizzle-kit doesn't read .env.local; Next.js does. Load it so `npx drizzle-kit push`
// targets the same DB the app uses (try/catch: file may be absent on fresh clones).
try {
  process.loadEnvFile(".env.local");
} catch {
  // no .env.local — rely on real env vars
}

// Local default MUST mirror src/db/index.ts (tmpdir, not the project dir — PGlite
// WAL writes inside the project triggered Turbopack full reloads in dev).
const localDb = process.env.LOCAL_DB_PATH
  ? resolve(process.env.LOCAL_DB_PATH)
  : join(tmpdir(), "jarvis-pg");
// PGlite can't create parent dirs itself.
mkdirSync(dirname(localDb), { recursive: true });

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
      dbCredentials: { url: localDb },
      out: "./drizzle",
      schema: "./src/db/schema.ts",
    };

export default defineConfig(config);

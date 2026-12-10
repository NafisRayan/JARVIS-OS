import { drizzle } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import postgres from "postgres";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

function pgliteDb(dir?: string): Database {
  // Real Postgres (WASM). `dir` undefined = in-memory; else persisted to disk.
  return drizzlePglite(new PGlite(dir), { schema }) as unknown as Database;
}

function createDb(): Database {
  const url = process.env.DATABASE_URL;
  if (url === "pglite:") {
    // In-memory Postgres — for tests.
    return pgliteDb();
  }
  if (url) {
    // Neon / any Postgres. max: 1 + prepare: false are pooler-safe (Neon pooler, PgBouncer).
    const client = postgres(url, { max: 1, prepare: false });
    return drizzle(client, { schema });
  }
  if (process.env.VERCEL) {
    throw new Error(
      "DATABASE_URL is required on Vercel (serverless has no persistent filesystem). Create a free Neon database and set DATABASE_URL.",
    );
  }
  // Local dev without a Postgres server: embedded real Postgres persisted to the
  // OS temp dir — outside the project so Turbopack's watcher never sees PGlite's
  // WAL/checkpoint writes (they used to trigger full page reloads in dev).
  // PGlite's internal mkdir is not recursive, so create the parent first.
  const dir = process.env.LOCAL_DB_PATH
    ? resolve(process.env.LOCAL_DB_PATH)
    : join(tmpdir(), "jarvis-pg");
  mkdirSync(dirname(dir), { recursive: true });
  return pgliteDb(dir);
}

const globalForDb = globalThis as unknown as { __jarvisDb?: Database };

function getDb(): Database {
  globalForDb.__jarvisDb ??= createDb();
  return globalForDb.__jarvisDb;
}

/** Lazily-initialized database handle. Init must NOT happen at module scope:
 * `next build` evaluates route modules ("collecting page data") on Vercel
 * where DATABASE_URL may legitimately be unset — a module-scope throw there
 * kills the whole build. The createDb error surfaces on first real query
 * instead, with the same actionable message. */
export const db: Database = new Proxy({} as Database, {
  get(_target, prop, receiver) {
    const real = getDb() as unknown as Record<string | symbol, unknown>;
    const value = Reflect.get(real, prop, receiver);
    return typeof value === "function" ? value.bind(real) : value;
  },
});

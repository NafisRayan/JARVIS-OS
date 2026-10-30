import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

function createDb() {
  const tursoUrl = process.env.TURSO_DATABASE_URL;
  if (tursoUrl) {
    const client = createClient({
      url: tursoUrl,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
    return drizzle(client, { schema });
  }
  const localPath = process.env.LOCAL_DB_PATH ?? "./data/jarvis.db";
  mkdirSync(dirname(localPath), { recursive: true });
  return drizzle(createClient({ url: `file:${localPath}` }), { schema });
}

const globalForDb = globalThis as unknown as { __jarvisDb?: ReturnType<typeof createDb> };

export const db = globalForDb.__jarvisDb ?? createDb();
if (!globalForDb.__jarvisDb) globalForDb.__jarvisDb = db;

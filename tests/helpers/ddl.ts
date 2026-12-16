import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { sql, is } from "drizzle-orm";
import * as schema from "@/db/schema";

/* Generates CREATE TABLE statements straight from the Drizzle schema so new
 * tests never drift from src/db/schema.ts. Defaults are omitted except for
 * SQL-level literals Drizzle exposes; the app supplies $defaultFn values. */

function sqlDefault(def: unknown): string | null {
  if (def === undefined || def === null) return null;
  if (typeof def === "boolean") return def ? "TRUE" : "FALSE";
  if (typeof def === "number") return String(def);
  if (typeof def === "string") return `'${def.replace(/'/g, "''")}'`;
  if (Array.isArray(def) || typeof def === "object") {
    if ((def as { queryChunks?: unknown }).queryChunks) return null; // sql`` default: skip
    return `'${JSON.stringify(def).replace(/'/g, "''")}'`;
  }
  return null;
}

export function ddlFor(table: PgTable): string {
  const cfg = getTableConfig(table);
  const cols = cfg.columns.map((c) => {
    let type = c.getSQLType().toUpperCase();
    if (c.columnType === "PgSerial") type = "SERIAL";
    const parts = [`"${c.name}"`, type];
    if (c.primary) parts.push("PRIMARY KEY");
    if (c.notNull && !c.primary) parts.push("NOT NULL");
    if (c.isUnique) parts.push("UNIQUE");
    const d = c.hasDefault ? sqlDefault(c.default) : null;
    if (d !== null) parts.push(`DEFAULT ${d}`);
    return parts.join(" ");
  });
  return `CREATE TABLE IF NOT EXISTS "${cfg.name}" (${cols.join(", ")})`;
}

export function allTables(): PgTable[] {
  return (Object.values(schema) as unknown[]).filter((v): v is PgTable => is(v, PgTable));
}

export async function createTables(
  db: { execute: (q: ReturnType<typeof sql.raw>) => Promise<unknown> },
  tables: PgTable[] = allTables(),
) {
  for (const t of tables) await db.execute(sql.raw(ddlFor(t)));
}

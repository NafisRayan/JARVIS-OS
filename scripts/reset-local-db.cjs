// Reset the local embedded Postgres (PGlite) data dir.
// Usage: node scripts/reset-local-db.cjs [--yes]
// The dev server holds the dir exclusively AND hard-kills tear the WAL, so
// after any crash a reset + `npx drizzle-kit push --force` is the fastest fix.
// Wipes local settings/chat/test data only — prod (Neon via DATABASE_URL) untouched.
const { join } = require("path");
const { tmpdir } = require("os");
const { rmSync } = require("fs");

const dir = process.env.LOCAL_DB_PATH
  ? require("path").resolve(process.env.LOCAL_DB_PATH)
  : join(tmpdir(), "jarvis-pg");

if (process.argv.includes("--yes") || process.env.CI) {
  rmSync(dir, { recursive: true, force: true });
  console.log(`deleted ${dir} — now run: npx drizzle-kit push --force`);
} else {
  console.log(`would delete ${dir}. Re-run with --yes to confirm.`);
}

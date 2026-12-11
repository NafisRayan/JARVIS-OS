// One-shot backfill: move legacy base64 video payloads into the bytea column.
// Run once after `drizzle-kit push` adds generated_videos.bytes:
//   DATABASE_URL=<neon-pooled-url> node scripts/backfill-video-bytes.mjs
// Safe to re-run (only touches rows with bytes IS NULL and non-empty data).
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url || url === "pglite:") {
  console.error("DATABASE_URL pointing at a real Postgres is required.");
  process.exit(1);
}

const sql = postgres(url, { max: 1, prepare: false });
try {
  const rows = await sql`
    UPDATE generated_videos
    SET bytes = decode(data, 'base64')
    WHERE bytes IS NULL AND data <> ''
    RETURNING id`;
  console.log(`Backfilled ${rows.length} video row(s) to bytea.`);
} finally {
  await sql.end();
}

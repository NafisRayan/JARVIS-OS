import { NextResponse } from "next/server";
import { connection } from "next/server";
import { exportBackup, importBackup, type Backup } from "@/lib/backup";
import { ownerOnly, requireOwner, requireSession, unauthorized } from "@/lib/route-auth";

/** GET /api/backup — download the full user-data backup as JSON. */
export async function GET() {
  await connection();
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const backup = await exportBackup();
  const date = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(backup, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="jarvis-backup-${date}.json"`,
    },
  });
}

// 50 MB: backups now carry generated images (small SVG/PNG payloads), so a
// heavy library can legitimately exceed the old 5 MB. Videos remain excluded
// by design (see exportBackup) — but note Vercel's serverless request body
// limit is ~4.5 MB regardless, so huge restores must go through the local
// server or a direct DB path; don't expect this route to accept them there.
const MAX_BACKUP_BYTES = 50_000_000;

/** POST /api/backup — restore user data from a previously exported backup. */
export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  // Reject oversized bodies before buffering them into memory.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BACKUP_BYTES) {
    return NextResponse.json({ error: "backup file too large" }, { status: 413 });
  }
  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_BACKUP_BYTES) {
    return NextResponse.json({ error: "backup file too large" }, { status: 413 });
  }
  let backup: Backup;
  try {
    backup = JSON.parse(raw) as Backup;
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  if (backup?.version !== 1 || typeof backup !== "object" || !Array.isArray(backup.todos)) {
    return NextResponse.json(
      { error: "not a valid JARVIS backup (expected version 1 with todos/notes/memories/events)" },
      { status: 400 },
    );
  }
  try {
    const { counts } = await importBackup(backup);
    return NextResponse.json({ restored: counts });
  } catch (err) {
    const message = err instanceof Error ? err.message : "invalid backup payload";
    if (message.startsWith("backup.")) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    throw err;
  }
}

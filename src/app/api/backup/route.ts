import { NextResponse } from "next/server";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { exportBackup, importBackup, type Backup } from "@/lib/backup";

async function requireSession(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** GET /api/backup — download the full user-data backup as JSON. */
export async function GET() {
  await connection();
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const backup = await exportBackup();
  const date = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(backup, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="jarvis-backup-${date}.json"`,
    },
  });
}

const MAX_BACKUP_BYTES = 5_000_000;

/** POST /api/backup — restore user data from a previously exported backup. */
export async function POST(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // Reject oversized bodies before buffering them into memory.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BACKUP_BYTES) {
    return NextResponse.json({ error: "backup file too large" }, { status: 413 });
  }
  const raw = await request.text();
  if (raw.length > MAX_BACKUP_BYTES) {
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
  const { counts } = await importBackup(backup);
  return NextResponse.json({ restored: counts });
}

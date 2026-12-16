import { NextResponse, connection } from "next/server";
import { cleanupOrphans, findOrphans, tableSizes } from "@/lib/storage-stats";
import { requireSession, unauthorized } from "@/lib/route-auth";

export async function GET() {
  await connection();
  if (!(await requireSession())) return unauthorized();
  const [tables, orphans] = await Promise.all([tableSizes(), findOrphans()]);
  return NextResponse.json({
    tables,
    orphans: { chunks: orphans.chunks.length, images: orphans.images.length, videos: orphans.videos.length },
  });
}

/** Delete orphans (the UI confirms first). */
export async function DELETE() {
  if (!(await requireSession())) return unauthorized();
  return NextResponse.json(await cleanupOrphans());
}

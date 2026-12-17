import { requireSession, unauthorized } from "@/lib/route-auth";
import { NextResponse } from "next/server";
import { listRecentEmails } from "@/lib/tools/gmail";

export async function GET(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const count = Number(new URL(request.url).searchParams.get("count") ?? 10);
  try {
    return NextResponse.json({ emails: await listRecentEmails(Math.min(Math.max(count, 1), 25)) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to read email" },
      { status: 500 },
    );
  }
}

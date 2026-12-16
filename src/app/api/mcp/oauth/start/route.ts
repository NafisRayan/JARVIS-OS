import { NextResponse } from "next/server";
import { startMcpOAuth } from "@/lib/mcp";
import { idParam, requireSession, unauthorized } from "@/lib/route-auth";

/** POST ?id= → { authUrl } to open, or { authorized: true }. */
export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const id = idParam(new URL(request.url).searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  try {
    const authUrl = await startMcpOAuth(id);
    return NextResponse.json(authUrl ? { authUrl } : { authorized: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "OAuth failed" }, { status: 502 });
  }
}

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { searchDocuments } from "@/lib/tools/documents";

export async function POST(request: Request) {
  if (!(await isValidSession((await cookies()).get(SESSION_COOKIE)?.value))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as {
    query?: unknown;
    k?: unknown;
  } | null;
  const query = typeof body?.query === "string" ? body.query : "";
  if (!query.trim()) {
    return NextResponse.json({ error: "query is required" }, { status: 400 });
  }
  const k = typeof body?.k === "number" && Number.isInteger(body.k) && body.k > 0 ? body.k : 5;
  const results = await searchDocuments(query, k);
  return NextResponse.json({ results });
}

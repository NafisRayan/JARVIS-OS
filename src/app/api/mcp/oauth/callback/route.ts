import { NextResponse } from "next/server";
import { finishMcpOAuth } from "@/lib/mcp";
import { requireSession } from "@/lib/route-auth";

/** OAuth redirect target. The owner's browser carries the session cookie; the
 * stored per-server `state` binds the code to the server that started it. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!(await requireSession())) return NextResponse.redirect(new URL("/login", url.origin));
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  let result = "error";
  if (code && state) {
    try {
      const server = await finishMcpOAuth(code, state, url.searchParams.get("iss") ?? undefined);
      result = server ? "connected" : "unknown-state";
    } catch {
      result = "error";
    }
  }
  return NextResponse.redirect(new URL(`/os?mcp=${result}#/settings`, url.origin));
}

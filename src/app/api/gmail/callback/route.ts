import { NextResponse } from "next/server";
import { exchangeCodeForTokens } from "@/lib/tools/gmail";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) {
    return NextResponse.redirect(new URL("/basic/settings?gmail=error", url.origin));
  }
  try {
    await exchangeCodeForTokens(code);
    return NextResponse.redirect(new URL("/basic/settings?gmail=connected", url.origin));
  } catch {
    return NextResponse.redirect(new URL("/basic/settings?gmail=error", url.origin));
  }
}

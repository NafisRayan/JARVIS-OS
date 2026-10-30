import { NextResponse } from "next/server";
import { gmailAuthUrl, isConnected } from "@/lib/tools/gmail";

export async function GET() {
  try {
    const connected = await isConnected();
    if (!process.env.GOOGLE_CLIENT_ID) {
      return NextResponse.json(
        { error: "Gmail not configured: set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (see README)" },
        { status: 400 },
      );
    }
    return NextResponse.json({ connected, authUrl: gmailAuthUrl() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gmail auth error" },
      { status: 500 },
    );
  }
}

import { NextResponse, connection } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { exportTranscript } from "@/lib/history";

async function requireSession(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function GET(request: Request) {
  await connection();
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const format = new URL(request.url).searchParams.get("format") ?? "md";
  const { markdown, json } = await exportTranscript();
  const date = new Date().toISOString().slice(0, 10);

  if (format === "json") {
    return new NextResponse(json, {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="jarvis-export-${date}.json"`,
      },
    });
  }
  return new NextResponse(markdown, {
    headers: {
      "Content-Type": "text/markdown",
      "Content-Disposition": `attachment; filename="jarvis-export-${date}.md"`,
    },
  });
}

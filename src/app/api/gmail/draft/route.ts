import { requireSession, unauthorized } from "@/lib/route-auth";
import { NextResponse } from "next/server";
import { createDraft } from "@/lib/tools/gmail";

export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const body = (await request.json().catch(() => null)) as {
    to?: string;
    subject?: string;
    body?: string;
  } | null;
  if (!body?.to || !body.subject || !body.body) {
    return NextResponse.json({ error: "to, subject and body are required" }, { status: 400 });
  }
  try {
    const result = await createDraft({ to: body.to, subject: body.subject, body: body.body });
    return NextResponse.json(JSON.parse(result));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create draft" },
      { status: 500 },
    );
  }
}

import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { generateText } from "ai";
import { getChatModel } from "@/lib/ai";
import { requireSession, unauthorized } from "@/lib/route-auth";

export const maxDuration = 60;

let guide: string | null = null;
async function loadGuide(): Promise<string> {
  if (guide !== null) return guide;
  try {
    guide = (await readFile(join(process.cwd(), "USER_GUIDE.md"), "utf8")).slice(0, 30_000);
  } catch {
    guide = "";
  }
  return guide;
}

/** Guide "Ask": answers how-to questions about JARVIS from USER_GUIDE.md. */
export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const body = (await request.json().catch(() => null)) as { question?: unknown } | null;
  const question = typeof body?.question === "string" ? body.question.trim().slice(0, 500) : "";
  if (!question) return NextResponse.json({ error: "question is required" }, { status: 400 });
  try {
    const { text } = await generateText({
      model: await getChatModel(),
      system:
        "You are the in-app guide for JARVIS. Answer the user's how-to question in at most 6 short sentences, using ONLY this user guide. " +
        "If the guide does not cover it, say so and suggest the closest feature.\n\n--- USER GUIDE ---\n" +
        (await loadGuide()),
      prompt: question,
      maxOutputTokens: 500,
    });
    return NextResponse.json({ answer: text.trim() });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "guide failed" }, { status: 502 });
  }
}

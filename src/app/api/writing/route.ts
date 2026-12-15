import { NextResponse } from "next/server";
import { z } from "zod";
import { getChatModel } from "@/lib/ai";
import { isWritingMode, MAX_WRITING_CHARS, rewrite, type WritingMode } from "@/lib/writing";
import { requireSession, unauthorized, zodError } from "@/lib/route-auth";

export const maxDuration = 60;

const Body = z.object({
  text: z.string().min(1).max(MAX_WRITING_CHARS),
  mode: z.string().refine(isWritingMode, "unknown mode"),
});

/** Writing tools (Scribe equivalent): rewrite text in a mode. */
export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return zodError(parsed.error.issues);
  try {
    const result = await rewrite(parsed.data.text, parsed.data.mode as WritingMode, await getChatModel());
    return NextResponse.json({ result });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "rewrite failed" }, { status: 502 });
  }
}

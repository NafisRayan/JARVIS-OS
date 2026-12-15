import { NextResponse } from "next/server";
import { inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { messages } from "@/db/schema";
import { requireSession, unauthorized, zodError } from "@/lib/route-auth";

const Body = z.object({ ids: z.array(z.string().min(1).max(200)).min(1).max(500) });

/** DELETE { ids } — remove a chat session's messages (by AI-SDK message id). */
export async function DELETE(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return zodError(parsed.error.issues);
  const deleted = await db
    .delete(messages)
    .where(inArray(sql<string>`${messages.parts}->>'id'`, parsed.data.ids))
    .returning({ id: messages.id });
  return NextResponse.json({ deleted: deleted.length });
}

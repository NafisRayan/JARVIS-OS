import { asc } from "drizzle-orm";
import { db } from "@/db";
import { messages as messagesTable } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await db
    .select()
    .from(messagesTable)
    .orderBy(asc(messagesTable.id))
    .limit(200);
  const recent = rows.slice(-50);
  return Response.json({
    messages: recent.map((r) => ({ role: r.role, content: r.content })),
  });
}

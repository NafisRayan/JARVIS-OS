import { asc } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import { messages as messagesTable } from "@/db/schema";

export async function GET() {
  await connection();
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

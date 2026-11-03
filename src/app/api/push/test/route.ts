import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { sendPushToAll } from "@/lib/push";

export async function POST() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!(await isValidSession(token))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  await connection();
  const sent = await sendPushToAll("JARVIS", "Test notification — all systems nominal.");
  return NextResponse.json({ sent });
}

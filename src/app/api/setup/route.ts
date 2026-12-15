import { NextResponse, connection } from "next/server";
import { z } from "zod";
import { getSetupState, settingsForPicks } from "@/lib/setup";
import { updateSettings, type Settings } from "@/lib/settings";
import { requireSession, unauthorized, zodError } from "@/lib/route-auth";

export async function GET() {
  await connection();
  if (!(await requireSession())) return unauthorized();
  return NextResponse.json(await getSetupState());
}

const Body = z.object({ picks: z.array(z.string().max(32)).max(16).optional(), done: z.boolean().optional() });

/** POST { picks?, done? } — apply "What you use" picks and/or finish setup. */
export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return zodError(parsed.error.issues);
  const patch: Partial<Settings> = parsed.data.picks ? (settingsForPicks(parsed.data.picks) as Partial<Settings>) : {};
  if (parsed.data.done !== undefined) patch.setupDone = parsed.data.done;
  await updateSettings(patch);
  return NextResponse.json(await getSetupState());
}

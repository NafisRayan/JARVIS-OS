import { NextResponse, after, connection } from "next/server";
import { ensureHookSecret, recordHookEvent } from "@/lib/hooks";
import { getSettings } from "@/lib/settings";
import { safeEqual } from "@/lib/auth";

const MAX_BODY_BYTES = 100 * 1024;

// Webhook-triggered automation rules run in `after()` and count toward this
// function's duration — a multi-step agent loop needs the room. 60s is the
// Vercel Hobby cap (10s default would kill the run mid-loop).
export const maxDuration = 60;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ source: string }> },
) {
  await connection(); // request-time: external callers must never hit a prerender
  const provided = request.headers.get("x-hook-secret");
  if (!provided) {
    return NextResponse.json({ error: "unauthorized: missing or invalid x-hook-secret header" }, { status: 401 });
  }
  await ensureHookSecret();
  const settings = await getSettings();
  if (!(await safeEqual(provided, settings.hookSecret))) {
    return NextResponse.json(
      { error: "unauthorized: missing or invalid x-hook-secret header" },
      { status: 401 },
    );
  }

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "payload too large (max 100 KB)" }, { status: 413 });
  }
  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "payload too large (max 100 KB)" }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "body must be valid JSON" }, { status: 400 });
  }

  const { source } = await params;
  const items = Array.isArray(body) ? body : [body];
  for (const item of items) {
    await recordHookEvent(source, item);
  }
  // Run webhook-triggered automation rules AFTER the response: the agent loop
  // takes seconds and the sender shouldn't wait. Next's after() keeps the work
  // alive post-response (it counts toward the function's duration), so it
  // survives Vercel's post-response freeze. Dynamic import: keeps the heavy
  // automations → chat-tools graph out of this route's module load. Failures
  // are swallowed — hook ingestion must never break.
  after(async () => {
    const { runTriggeredRules } = await import("@/lib/automations");
    await runTriggeredRules(source).catch(() => {});
  });
  return NextResponse.json({ accepted: items.length });
}

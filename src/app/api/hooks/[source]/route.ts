import { NextResponse } from "next/server";
import { connection } from "next/server";
import { ensureHookSecret, recordHookEvent } from "@/lib/hooks";
import { getSettings } from "@/lib/settings";
import { safeEqual } from "@/lib/auth";

const MAX_BODY_BYTES = 100 * 1024;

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
  return NextResponse.json({ accepted: items.length });
}

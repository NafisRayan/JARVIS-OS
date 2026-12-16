import { NextResponse, connection } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/auth";
import { addInboxItem, classifyText, INBOX_MAX_BLOB, listInbox } from "@/lib/inbox";
import { listDevices, parseDeviceToken } from "@/lib/devices";
import { requireSession, unauthorized } from "@/lib/route-auth";

async function sender() {
  const id = parseDeviceToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!id) return { id: null, name: "Main device" };
  const dev = (await listDevices()).find((d) => d.id === id);
  return { id, name: dev?.name ?? "Device" };
}

export async function GET() {
  await connection();
  if (!(await requireSession())) return unauthorized();
  return NextResponse.json({ items: await listInbox(30) });
}

/** JSON {text} or multipart {file}. */
export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const from = await sender();
  try {
    if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return NextResponse.json({ error: "file required" }, { status: 400 });
      if (file.size > INBOX_MAX_BLOB) return NextResponse.json({ error: "File too large (max 10 MB)" }, { status: 413 });
      const item = await addInboxItem({
        kind: file.type.startsWith("image/") ? "image" : "file",
        name: file.name,
        mime: file.type,
        blob: Buffer.from(await file.arrayBuffer()),
        fromDeviceId: from.id,
        fromDeviceName: from.name,
      });
      return NextResponse.json({ item });
    }
    const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text) return NextResponse.json({ error: "text required" }, { status: 400 });
    const item = await addInboxItem({ kind: classifyText(text), content: text, fromDeviceId: from.id, fromDeviceName: from.name });
    return NextResponse.json({ item });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "failed" }, { status: 400 });
  }
}

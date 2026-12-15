import { NextResponse } from "next/server";
import { addInboxItem, classifyText, INBOX_MAX_BLOB } from "@/lib/inbox";
import { requireSession } from "@/lib/route-auth";

/* PWA Web Share Target (manifest.json share_target) + desktop bookmarklet.
 * Shared text/links/files land in the device inbox, then the app opens with
 * an action sheet (Improve / Ask / Save note). Replaces Android's native
 * PROCESS_TEXT entry without needing an Android build. */

async function handle(request: Request, fields: { title?: string; text?: string; url?: string; file?: File | null }) {
  const origin = new URL(request.url).origin;
  if (!(await requireSession())) return NextResponse.redirect(new URL("/login", origin), 303);
  try {
    let id: number;
    if (fields.file && fields.file.size > 0) {
      if (fields.file.size > INBOX_MAX_BLOB) throw new Error("too large");
      id = (
        await addInboxItem({
          kind: fields.file.type.startsWith("image/") ? "image" : "file",
          name: fields.file.name,
          mime: fields.file.type,
          blob: Buffer.from(await fields.file.arrayBuffer()),
          content: fields.text ?? "",
          fromDeviceName: "Share sheet",
        })
      ).id;
    } else {
      const text = [fields.title, fields.text, fields.url].filter((s) => s && s.trim()).join("\n").trim();
      if (!text) return NextResponse.redirect(new URL("/os", origin), 303);
      id = (await addInboxItem({ kind: classifyText(text), content: text, fromDeviceName: "Share sheet" })).id;
    }
    return NextResponse.redirect(new URL(`/os?shared=${id}#/chat`, origin), 303);
  } catch {
    return NextResponse.redirect(new URL("/os?shared=error#/chat", origin), 303);
  }
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const str = (k: string) => {
    const v = form?.get(k);
    return typeof v === "string" ? v : undefined;
  };
  const f = form?.get("file") ?? form?.get("files");
  return handle(request, { title: str("title"), text: str("text"), url: str("url"), file: f instanceof File ? f : null });
}

export async function GET(request: Request) {
  const u = new URL(request.url).searchParams;
  return handle(request, { title: u.get("title") ?? undefined, text: u.get("text") ?? undefined, url: u.get("url") ?? undefined });
}

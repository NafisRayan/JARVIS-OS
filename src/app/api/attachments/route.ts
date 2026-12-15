import { NextResponse } from "next/server";
import { attachmentToText, MAX_ATTACHMENT_BYTES } from "@/lib/attachments";
import { getActiveProvider } from "@/lib/providers";
import { ingestDocument } from "@/lib/tools/documents";
import { requireSession, unauthorized } from "@/lib/route-auth";

/** Turn an uploaded file into a text block for the chat composer. With
 * save=1 the full text is also stored in the knowledge base (project-scoped
 * when projectId is given). */
export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "multipart form with a file is required" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "file is required" }, { status: 400 });
  if (file.size > MAX_ATTACHMENT_BYTES) return NextResponse.json({ error: "File too large (max 2 MB)" }, { status: 413 });
  const raw = new Uint8Array(await file.arrayBuffer());
  try {
    const provider = await getActiveProvider();
    const { block, truncated } = await attachmentToText(file.name, file.type || "", raw, provider.contextWindow);
    let savedId: number | null = null;
    if (form.get("save") === "1") {
      const projectId = Number(form.get("projectId")) || null;
      const full = block.replace(/^\[Attached: [^\]]*\]\n/, "");
      savedId = (await ingestDocument({ name: file.name, mime: file.type || "text/plain", text: full, projectId })).id;
    }
    return NextResponse.json({ name: file.name, block, truncated, savedId });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "could not read file" }, { status: 400 });
  }
}

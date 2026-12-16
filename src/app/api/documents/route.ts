import { NextResponse, connection } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { deleteDocument, ingestDocument, listDocuments } from "@/lib/tools/documents";
import { MAX_PDF_BYTES, MAX_TEXT_BYTES, extractDocumentText } from "@/lib/documents";

const MAX_TEXT_CHARS = 200_000;

async function requireSession(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function GET() {
  await connection();
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const documents = await listDocuments();
  return NextResponse.json({ documents });
}

export async function POST(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "multipart form data with a file field is required" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }
  const name = file.name.trim();
  const mime = file.type || "text/plain";
  const isPdf = mime === "application/pdf" || name.toLowerCase().endsWith(".pdf");
  const limit = isPdf ? MAX_PDF_BYTES : MAX_TEXT_BYTES;
  const limitLabel = isPdf ? "10 MB limit for PDFs" : "400 KB limit for text documents";
  if (file.size > limit) {
    return NextResponse.json({ error: `file too large (${limitLabel})` }, { status: 413 });
  }
  if (!name) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }
  const raw = new Uint8Array(await file.arrayBuffer());
  let extracted: { text: string; warning?: string };
  try {
    extracted = await extractDocumentText(name, mime, raw);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "could not read file" }, { status: 400 });
  }
  const text = extracted.text;
  if (!text.trim()) {
    return NextResponse.json({ error: "no extractable text in file" }, { status: 400 });
  }
  if (text.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "text too large (max 200000 chars)" }, { status: 413 });
  }
  const projectId = Number(form.get("projectId")) || null;
  const result = await ingestDocument({ name, mime, text, projectId });
  return NextResponse.json({ ...result, warning: extracted.warning }, { status: 201 });
}

export async function DELETE(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "valid id is required" }, { status: 400 });
  }
  const deleted = await deleteDocument(id);
  if (!deleted) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

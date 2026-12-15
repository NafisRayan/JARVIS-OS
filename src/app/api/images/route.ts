import { NextResponse, connection } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { deleteImage, generateAndStoreImage, listImages } from "@/lib/imagegen";
import { getSettings } from "@/lib/settings";
import { applyStyle, checkImagePrompt } from "@/lib/image-styles";

async function requireSession(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

const PAGE = 30;

export async function GET(request: Request) {
  await connection();
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const page = Math.max(0, Number(new URL(request.url).searchParams.get("page")) || 0);
  const rows = await listImages(PAGE + 1, page * PAGE);
  return NextResponse.json({ images: rows.slice(0, PAGE), hasMore: rows.length > PAGE, page });
}

/** Restyle / generate from the gallery: { prompt, style? } → { image }. */
export async function POST(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as { prompt?: unknown; style?: unknown } | null;
  const prompt = typeof body?.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
  if (!prompt) return NextResponse.json({ error: "prompt is required" }, { status: 400 });
  const style = typeof body?.style === "string" ? body.style : undefined;
  const settings = await getSettings();
  if (settings.imageSafety) {
    const check = checkImagePrompt(prompt);
    if (!check.ok) return NextResponse.json({ error: check.reason }, { status: 400 });
  }
  try {
    const img = await generateAndStoreImage(applyStyle(prompt, style), "1024x1024");
    return NextResponse.json({ image: { id: img.id, prompt: applyStyle(prompt, style), url: img.url, createdAt: new Date().toISOString() } });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "generation failed" }, { status: 502 });
  }
}

export async function DELETE(request: Request) {
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "valid id is required" }, { status: 400 });
  }
  const deleted = await deleteImage(id);
  if (!deleted) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  return NextResponse.json({ deleted: id });
}

import { NextResponse, connection } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { getImage } from "@/lib/imagegen";

async function requireSession(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await connection();
  if (!(await requireSession())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "valid id is required" }, { status: 400 });
  }
  const image = await getImage(id);
  if (!image) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const headers = new Headers({
    "content-type": image.mime,
    "cache-control": "private, max-age=3600",
    "x-content-type-options": "nosniff",
    // SVG can carry script; opened directly it must not run same-origin.
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  });
  if (new URL(request.url).searchParams.get("download") === "1") {
    const ext = image.mime.split("/")[1]?.replace("svg+xml", "svg") ?? "bin";
    headers.set("content-disposition", `attachment; filename="jarvis-image-${id}.${ext}"`);
  }
  if (image.mime === "image/svg+xml") {
    // SVG data is raw markup, not base64.
    return new Response(image.data, { headers });
  }
  return new Response(Buffer.from(image.data, "base64"), { headers });
}

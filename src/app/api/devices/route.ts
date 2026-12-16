import { NextResponse, connection } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import QRCode from "qrcode";
import { SESSION_COOKIE } from "@/lib/auth";
import { createPairCode, listDevices, parseDeviceToken, renameDevice, revokeDevice } from "@/lib/devices";
import { idParam, ownerOnly, requireOwner, requireSession, unauthorized, zodError } from "@/lib/route-auth";

export async function GET() {
  await connection();
  if (!(await requireSession())) return unauthorized();
  const current = parseDeviceToken((await cookies()).get(SESSION_COOKIE)?.value);
  return NextResponse.json({ devices: await listDevices(), currentDeviceId: current });
}

/** Mint a pairing code + QR (SVG) for a new device. */
export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const { code, expiresAt } = await createPairCode();
  const origin = process.env.APP_URL?.replace(/\/+$/, "") || new URL(request.url).origin;
  const url = `${origin}/pair/${code}`;
  const qrSvg = await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 1 });
  return NextResponse.json({ code, url, expiresAt, qrSvg });
}

const Patch = z.object({ id: z.number().int(), name: z.string().min(1).max(64) });

export async function PATCH(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const parsed = Patch.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return zodError(parsed.error.issues);
  return (await renameDevice(parsed.data.id, parsed.data.name))
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "not found" }, { status: 404 });
}

export async function DELETE(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const id = idParam(new URL(request.url).searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  return (await revokeDevice(id)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
}

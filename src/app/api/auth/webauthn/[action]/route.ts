import { NextResponse, connection } from "next/server";
import { expectedSessionToken, SESSION_COOKIE } from "@/lib/auth";
import { recordSuccess } from "@/lib/auth-guard";
import { ownerOnly, requireOwner, requireSession, unauthorized } from "@/lib/route-auth";
import {
  authenticationOptions,
  deleteCredential,
  listCredentials,
  registrationOptions,
  verifyAuthentication,
  verifyRegistration,
} from "@/lib/webauthn";

/* /api/auth/* is proxy-excluded (login must work logged out), so every
 * owner-only action here checks the session itself.
 *   GET  list              (session)  → registered passkeys
 *   POST register-options  (session)
 *   POST register-verify   (session)
 *   POST login-options     (public)
 *   POST login-verify      (public, lockout applies) → session cookie
 *   DELETE remove?id=      (session) */

type Ctx = { params: Promise<{ action: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  await connection();
  if ((await ctx.params).action !== "list") return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await requireSession())) return unauthorized();
  return NextResponse.json({ credentials: await listCredentials() });
}

export async function POST(request: Request, ctx: Ctx) {
  const action = (await ctx.params).action;
  const origin = new URL(request.url).origin;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  try {
    switch (action) {
      case "register-options":
        if (!(await requireSession())) return unauthorized();
        if (!(await requireOwner())) return ownerOnly();
        return NextResponse.json(await registrationOptions(origin));
      case "register-verify": {
        if (!(await requireSession())) return unauthorized();
        if (!(await requireOwner())) return ownerOnly();
        const ok = await verifyRegistration(origin, body?.response as never, typeof body?.name === "string" ? body.name : "Passkey");
        return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "verification failed" }, { status: 400 });
      }
      case "login-options":
        return NextResponse.json(await authenticationOptions(origin));
      case "login-verify": {
        // Passkeys are exempt from the passphrase lockout on purpose: an
        // attacker spraying wrong passphrases must not lock the owner out.
        const ok = await verifyAuthentication(origin, body?.response as never).catch(() => false);
        if (!ok) return NextResponse.json({ error: "Passkey not recognised." }, { status: 401 });
        await recordSuccess();
        const res = NextResponse.json({ ok: true });
        res.cookies.set(SESSION_COOKIE, await expectedSessionToken(), {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          maxAge: 60 * 60 * 24 * 30,
          path: "/",
        });
        return res;
      }
      default:
        return NextResponse.json({ error: "not found" }, { status: 404 });
    }
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "passkey error" }, { status: 400 });
  }
}

export async function DELETE(request: Request, ctx: Ctx) {
  if ((await ctx.params).action !== "remove") return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  return (await deleteCredential(id)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
}

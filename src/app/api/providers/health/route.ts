import { NextResponse, connection } from "next/server";
import { getActiveProvider, getProvider, isProviderConfigured } from "@/lib/providers";
import { checkProviderHealth } from "@/lib/provider-health";
import { assertPublicUrl } from "@/lib/safe-fetch";
import { idParam, requireSession, unauthorized } from "@/lib/route-auth";

/** GET ?id= (or the active profile) → { ok, latencyMs, error? }. */
export async function GET(request: Request) {
  await connection();
  if (!(await requireSession())) return unauthorized();
  const id = idParam(new URL(request.url).searchParams.get("id"));
  const p = id ? await getProvider(id) : await getActiveProvider();
  if (!p || !isProviderConfigured(p)) return NextResponse.json({ ok: false, latencyMs: 0, error: "not configured" });
  try {
    // same SSRF rule as /api/models (loopback allowed in dev / with the opt-in)
    if (process.env.NODE_ENV === "production" && process.env.JARVIS_ALLOW_PRIVATE_URLS !== "1") await assertPublicUrl(p.baseUrl);
  } catch {
    return NextResponse.json({ ok: false, latencyMs: 0, error: "blocked internal host" });
  }
  return NextResponse.json(await checkProviderHealth(p));
}

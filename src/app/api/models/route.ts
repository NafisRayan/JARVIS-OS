import { requireSession, unauthorized, requireOwner, ownerOnly } from "@/lib/route-auth";
import { NextResponse, connection } from "next/server";
import { z } from "zod";
import { safeFetchText } from "@/lib/safe-fetch";
import { getSettings } from "@/lib/settings";
import { getActiveProvider, getProvider, setActiveModel } from "@/lib/providers";

/** Sets the model of the active provider (profile, or legacy settings). */
export async function PATCH(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const parsed = z.object({ model: z.string().trim().min(1).max(512) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "model is required" }, { status: 400 });
  }
  await setActiveModel(parsed.data.model);
  return NextResponse.json({ model: parsed.data.model });
}

/** Lists models of the active provider. */
export async function GET() {
  await connection();
  if (!(await requireSession())) return unauthorized();
  const p = await getActiveProvider();
  return listModels(p.baseUrl, p.apiKey, p.kind === "ollama");
}

/** Lists models for credentials typed in Settings but not saved yet. The key
 * travels in the body (never the URL); a blank key falls back to the saved
 * one: that profile's key when `providerId` is given, the legacy key for the
 * legacy form (no `kind`), none for a new profile draft. The stored key is
 * only reused for the stored base URL: never sent to a different host. */
export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const parsed = z
    .object({
      baseUrl: z.string().trim().max(2048).optional(),
      apiKey: z.string().max(4096).optional(),
      providerId: z.number().int().positive().optional(),
      kind: z.string().max(32).optional(),
    })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }
  // A new profile draft (kind given, no id) has no stored key to fall back on —
  // never send the legacy key to a host typed into a different profile.
  const saved = parsed.data.providerId
    ? await getProvider(parsed.data.providerId)
    : parsed.data.kind !== undefined
      ? { baseUrl: "", apiKey: "" }
      : await getSettings();
  if (!saved) return NextResponse.json({ error: "provider not found" }, { status: 404 });
  const baseUrl = parsed.data.baseUrl || saved.baseUrl;
  const sameHost = sameBaseUrl(baseUrl, saved.baseUrl);
  return listModels(
    baseUrl,
    parsed.data.apiKey || (sameHost ? saved.apiKey : ""),
    (parsed.data.kind ?? ("kind" in saved ? saved.kind : "")) === "ollama",
  );
}

/** Equal after trimming trailing slashes (how saved base URLs are normalized). */
function sameBaseUrl(a: string, b: string): boolean {
  const norm = (u: string) => u.trim().replace(/\/+$/, "");
  return Boolean(b) && norm(a) === norm(b);
}

async function listModels(baseUrl: string, apiKey: string, keyless = false) {
  if (!baseUrl || (!apiKey && !keyless)) {
    return NextResponse.json({ error: "Set base URL and API key first" }, { status: 400 });
  }
  let url: URL;
  try {
    url = new URL(`${baseUrl.replace(/\/+$/, "")}/models`);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("bad protocol");
  } catch {
    return NextResponse.json({ error: "Base URL is not a valid http(s) URL" }, { status: 400 });
  }
  try {
    // SSRF guard: user-configured baseUrl, re-checked on every redirect hop.
    const { res, text } = await safeFetchText(url, { headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {} });
    if (!res.ok) {
      // Don't echo the upstream body — it can carry provider internals.
      return NextResponse.json({ error: `Provider /models failed (${res.status})` }, { status: 502 });
    }
    let json: { data?: Array<{ id?: string }> };
    try {
      json = JSON.parse(text) as { data?: Array<{ id?: string }> };
    } catch {
      return NextResponse.json({ error: "Provider /models returned invalid JSON" }, { status: 502 });
    }
    const models = (json.data ?? []).map((m) => m.id).filter((id): id is string => Boolean(id));
    return NextResponse.json({ models });
  } catch (err) {
    // Surface a blocked internal host distinctly (no secrets in that message)
    // so a misconfigured Settings base URL is diagnosable.
    return NextResponse.json(
      {
        error:
          err instanceof Error && /blocked /.test(err.message) ? err.message : "Could not reach the provider",
      },
      { status: 502 },
    );
  }
}

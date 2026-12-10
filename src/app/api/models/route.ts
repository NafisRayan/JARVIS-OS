import { NextResponse } from "next/server";
import { z } from "zod";
import { safeFetchText } from "@/lib/safe-fetch";
import { getSettings, updateSettings } from "@/lib/settings";

/** Sets the active model. */
export async function PATCH(request: Request) {
  const parsed = z.object({ model: z.string().trim().min(1).max(512) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "model is required" }, { status: 400 });
  }
  const updated = await updateSettings({ model: parsed.data.model });
  return NextResponse.json({ model: updated.model });
}

/** Lists models using the saved provider credentials. */
export async function GET() {
  const s = await getSettings();
  return listModels(s.baseUrl, s.apiKey);
}

/** Lists models for credentials typed in Settings but not saved yet. The key
 * travels in the body (never the URL); a blank key falls back to the saved one. */
export async function POST(request: Request) {
  const parsed = z
    .object({ baseUrl: z.string().trim().max(2048).optional(), apiKey: z.string().max(4096).optional() })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }
  const s = await getSettings();
  return listModels(parsed.data.baseUrl || s.baseUrl, parsed.data.apiKey || s.apiKey);
}

async function listModels(baseUrl: string, apiKey: string) {
  if (!baseUrl || !apiKey) {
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
    const { res, text } = await safeFetchText(url, { headers: { Authorization: `Bearer ${apiKey}` } });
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

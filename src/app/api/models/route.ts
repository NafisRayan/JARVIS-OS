import { NextResponse } from "next/server";
import { getSettings, updateSettings } from "@/lib/settings";

/* Sets the active model. */
export async function PATCH(request: Request) {
  const body = (await request.json().catch(() => null)) as { model?: string } | null;
  if (typeof body?.model !== "string" || !body.model.trim()) {
    return NextResponse.json({ error: "model is required" }, { status: 400 });
  }
  const updated = await updateSettings({ model: body.model.trim() });
  return NextResponse.json({ model: updated.model });
}

/* Lists models from the user's OpenAI-compatible provider. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const settings = await getSettings();
  const baseUrl = url.searchParams.get("baseUrl") ?? settings.baseUrl;
  const apiKey = url.searchParams.get("apiKey") ?? settings.apiKey;
  if (!baseUrl || !apiKey) {
    return NextResponse.json({ error: "Set base URL and API key first" }, { status: 400 });
  }
  try {
    const res = await fetch(`${baseUrl}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) {
      throw new Error(`Provider /models failed: ${res.status} ${await res.text()}`);
    }
    const json = (await res.json()) as { data?: Array<{ id?: string }> };
    const models = (json.data ?? [])
      .map((m) => m.id)
      .filter((id): id is string => Boolean(id));
    return NextResponse.json({ models });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list models" },
      { status: 502 },
    );
  }
}

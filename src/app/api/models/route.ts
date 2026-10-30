import { NextResponse } from "next/server";
import { listModels } from "@/lib/openai";
import { getSettings } from "@/lib/settings";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const baseUrl = url.searchParams.get("baseUrl") ?? (await getSettings()).baseUrl;
  const apiKey = url.searchParams.get("apiKey") ?? (await getSettings()).apiKey;
  if (!baseUrl || !apiKey) {
    return NextResponse.json(
      { error: "Set base URL and API key first" },
      { status: 400 },
    );
  }
  try {
    return NextResponse.json({ models: await listModels(baseUrl, apiKey) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list models" },
      { status: 502 },
    );
  }
}

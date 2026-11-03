import { NextResponse } from "next/server";
import { getSettings, updateSettings, type Settings } from "@/lib/settings";

export async function GET() {
  return NextResponse.json(await getSettings());
}

export async function PUT(request: Request) {
  const body = (await request.json().catch(() => null)) as Partial<Settings> | null;
  if (!body) {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }
  const patch: Partial<Settings> = {};
  if (typeof body.baseUrl === "string") patch.baseUrl = body.baseUrl;
  if (typeof body.apiKey === "string") patch.apiKey = body.apiKey;
  if (typeof body.model === "string") patch.model = body.model;
  if (typeof body.visionCapable === "boolean") patch.visionCapable = body.visionCapable;
  if (typeof body.toolCapable === "boolean") patch.toolCapable = body.toolCapable;
  if (typeof body.ttsVoice === "string") patch.ttsVoice = body.ttsVoice;
  if (typeof body.codeExecution === "boolean") patch.codeExecution = body.codeExecution;
  if (Array.isArray(body.rssFeeds)) {
    patch.rssFeeds = body.rssFeeds.filter((f) => typeof f === "string");
  }
  return NextResponse.json(await updateSettings(patch));
}

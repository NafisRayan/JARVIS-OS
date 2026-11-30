import { NextResponse } from "next/server";
import { getSettings, updateSettings, type Settings } from "@/lib/settings";

export async function GET() {
  const s = await getSettings();
  // Display-only: whether the Telegram bridge env vars are present (not persisted).
  const telegramConfigured = Boolean(
    process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_WEBHOOK_SECRET,
  );
  return NextResponse.json({ ...s, telegramConfigured });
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
  if (typeof body.sttApiKey === "string") patch.sttApiKey = body.sttApiKey;
  if (typeof body.location === "string") patch.location = body.location;
  if (typeof body.embeddingsModel === "string") patch.embeddingsModel = body.embeddingsModel;
  if (body.imageMode === "programmatic" || body.imageMode === "model") patch.imageMode = body.imageMode;
  if (typeof body.imageModel === "string") patch.imageModel = body.imageModel;
  if (typeof body.videoModel === "string") patch.videoModel = body.videoModel;
  if (typeof body.vapidPublicKey === "string") patch.vapidPublicKey = body.vapidPublicKey;
  if (typeof body.vapidPrivateKey === "string") patch.vapidPrivateKey = body.vapidPrivateKey;
  if (typeof body.disabledSkills === "string") patch.disabledSkills = body.disabledSkills;
  if (Array.isArray(body.rssFeeds)) {
    patch.rssFeeds = body.rssFeeds.filter((f) => typeof f === "string");
  }
  return NextResponse.json(await updateSettings(patch));
}

import { requireSession, unauthorized, requireOwner, ownerOnly } from "@/lib/route-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSettings, toPublicSettings, updateSettings, type Settings } from "@/lib/settings";

export async function GET() {
  if (!(await requireSession())) return unauthorized();
  const s = await getSettings();
  // Display-only: whether the Telegram bridge env vars are present (not persisted).
  const telegramConfigured = Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_WEBHOOK_SECRET);
  const pub = toPublicSettings(s);
  // The hook secret authorises automations: only the owner device may read it,
  // not a paired (possibly lost) device.
  if (!(await requireOwner())) pub.hookSecret = "";
  return NextResponse.json({ ...pub, telegramConfigured });
}

const SettingsPatch = z
  .object({
    baseUrl: z.string().max(2048),
    // Secrets are write-only: an empty string means "leave unchanged".
    apiKey: z.string().max(4096),
    sttApiKey: z.string().max(4096),
    model: z.string().max(512),
    visionCapable: z.boolean(),
    toolCapable: z.boolean(),
    codeExecution: z.boolean(),
    ttsVoice: z.string().max(128),
    location: z.string().max(256),
    embeddingsModel: z.string().max(512),
    imageMode: z.enum(["programmatic", "model"]),
    imageModel: z.string().max(512),
    videoModel: z.string().max(512),
    disabledSkills: z.string().max(65_536),
    rssFeeds: z.array(z.string().max(2048)).max(100),
    searchProvider: z.enum(["ddg", "brave", "tavily"]),
    searchApiKey: z.string().max(4096),
    imageEnhance: z.boolean(),
    imageSafety: z.boolean(),
    sttModel: z.enum(["whisper-tiny", "whisper-base", "whisper-small"]),
    sttLanguage: z.string().min(2).max(16),
    micMode: z.enum(["hold", "tap", "auto", "handsfree"]),
    idleLockMinutes: z.number().int().min(0).max(1440),
    setupDone: z.boolean(),
    featurePicks: z.array(z.string().max(64)).max(32),
    theme: z.enum(["system", "dark", "light"]),
    uiLanguage: z.string().min(2).max(16),
  })
  .partial();

export async function PUT(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const parsed = SettingsPatch.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body", issues: parsed.error.issues }, { status: 400 });
  }
  const patch: Partial<Settings> = { ...parsed.data };
  if (!patch.apiKey) delete patch.apiKey;
  if (!patch.sttApiKey) delete patch.sttApiKey;
  if (!patch.searchApiKey) delete patch.searchApiKey;
  return NextResponse.json(toPublicSettings(await updateSettings(patch)));
}

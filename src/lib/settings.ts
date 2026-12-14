import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";

export type Settings = {
  baseUrl: string;
  apiKey: string;
  model: string;
  visionCapable: boolean;
  toolCapable: boolean;
  ttsVoice: string;
  sttApiKey: string;
  codeExecution: boolean;
  location: string;
  embeddingsModel: string;
  imageMode: "programmatic" | "model";
  imageModel: string;
  videoModel: string;
  hookSecret: string;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  disabledSkills: string;
  rssFeeds: string[];
  /** providers.id of the active profile; null = first profile / legacy. */
  activeProviderId: number | null;
};

/** Settings as sent to the browser: provider keys are replaced by "is set"
 * flags and the VAPID private key is omitted. The hook secret stays — the
 * owner needs it to configure webhook senders. */
export type PublicSettings = Omit<Settings, "apiKey" | "sttApiKey" | "vapidPrivateKey"> & {
  apiKey: "";
  sttApiKey: "";
  apiKeySet: boolean;
  sttApiKeySet: boolean;
};

export function toPublicSettings(s: Settings): PublicSettings {
  const pub: Partial<Settings> = { ...s };
  delete pub.vapidPrivateKey;
  return {
    ...(pub as Omit<Settings, "vapidPrivateKey">),
    apiKey: "",
    sttApiKey: "",
    apiKeySet: Boolean(s.apiKey),
    sttApiKeySet: Boolean(s.sttApiKey),
  };
}

const DEFAULT_FEEDS = [
  "https://feeds.bbci.co.uk/news/world/rss.xml",
  "https://www.theguardian.com/world/rss",
  "https://feeds.arstechnica.com/arstechnica/index",
  "https://feeds.npr.org/1001/rss.xml",
];

export async function getSettings(): Promise<Settings> {
  const rows = await db.select().from(settings).where(eq(settings.id, 1));
  const row = rows[0];
  if (!row) {
    const inserted = await db
      .insert(settings)
      .values({ id: 1 })
      .onConflictDoNothing()
      .returning();
    const r = inserted[0];
    return toSettings(
      r ?? {
        baseUrl: "",
        apiKey: "",
        model: "",
        visionCapable: false,
        toolCapable: true,
        ttsVoice: "bm_daniel",
        sttApiKey: "",
        codeExecution: false,
        location: "",
        embeddingsModel: "",
        imageMode: "programmatic",
        imageModel: "",
        videoModel: "",
        hookSecret: "",
        vapidPublicKey: "",
        vapidPrivateKey: "",
        disabledSkills: "[]",
        rssFeeds: JSON.stringify(DEFAULT_FEEDS),
        activeProviderId: null,
      },
    );
  }
  return toSettings(row);
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  await getSettings(); // ensure row exists
  const values: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.baseUrl !== undefined) values.baseUrl = patch.baseUrl.replace(/\/+$/, "");
  if (patch.apiKey !== undefined) values.apiKey = patch.apiKey;
  if (patch.model !== undefined) values.model = patch.model;
  if (patch.visionCapable !== undefined) values.visionCapable = patch.visionCapable;
  if (patch.toolCapable !== undefined) values.toolCapable = patch.toolCapable;
  if (patch.ttsVoice !== undefined) values.ttsVoice = patch.ttsVoice;
  if (patch.sttApiKey !== undefined) values.sttApiKey = patch.sttApiKey;
  if (patch.codeExecution !== undefined) values.codeExecution = patch.codeExecution;
  if (patch.location !== undefined) values.location = patch.location;
  if (patch.embeddingsModel !== undefined) values.embeddingsModel = patch.embeddingsModel;
  if (patch.imageMode === "programmatic" || patch.imageMode === "model") values.imageMode = patch.imageMode;
  if (patch.imageModel !== undefined) values.imageModel = patch.imageModel;
  if (patch.videoModel !== undefined) values.videoModel = patch.videoModel;
  if (patch.hookSecret !== undefined) values.hookSecret = patch.hookSecret;
  if (patch.vapidPublicKey !== undefined) values.vapidPublicKey = patch.vapidPublicKey;
  if (patch.vapidPrivateKey !== undefined) values.vapidPrivateKey = patch.vapidPrivateKey;
  if (patch.disabledSkills !== undefined) values.disabledSkills = patch.disabledSkills;
  if (patch.rssFeeds !== undefined) values.rssFeeds = JSON.stringify(patch.rssFeeds);
  if (patch.activeProviderId !== undefined) values.activeProviderId = patch.activeProviderId;
  await db.update(settings).set(values).where(eq(settings.id, 1));
  return getSettings();
}

type SettingsRowLike = {
  baseUrl: string;
  apiKey: string;
  model: string;
  visionCapable: boolean;
  toolCapable: boolean;
  ttsVoice: string;
  sttApiKey: string;
  codeExecution: boolean;
  location: string;
  embeddingsModel: string;
  imageMode: string;
  imageModel: string;
  videoModel: string;
  hookSecret: string;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  disabledSkills: string;
  rssFeeds: string;
  activeProviderId?: number | null;
};

function toSettings(row: SettingsRowLike): Settings {
  let feeds: string[] = DEFAULT_FEEDS;
  try {
    const parsed = JSON.parse(row.rssFeeds);
    if (Array.isArray(parsed)) feeds = parsed.filter((f) => typeof f === "string");
  } catch {
    // keep defaults
  }
  return {
    baseUrl: row.baseUrl,
    apiKey: row.apiKey,
    model: row.model,
    visionCapable: row.visionCapable,
    toolCapable: row.toolCapable,
    ttsVoice: row.ttsVoice,
    sttApiKey: row.sttApiKey,
    codeExecution: row.codeExecution,
    location: row.location,
    embeddingsModel: row.embeddingsModel,
    imageMode: row.imageMode === "model" ? "model" : "programmatic",
    imageModel: row.imageModel,
    videoModel: row.videoModel,
    hookSecret: row.hookSecret,
    vapidPublicKey: row.vapidPublicKey,
    vapidPrivateKey: row.vapidPrivateKey,
    disabledSkills: row.disabledSkills,
    rssFeeds: feeds,
    activeProviderId: row.activeProviderId ?? null,
  };
}

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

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
  searchProvider: "ddg" | "brave" | "tavily";
  searchApiKey: string;
  imageEnhance: boolean;
  imageSafety: boolean;
  sttModel: "whisper-tiny" | "whisper-base" | "whisper-small";
  sttLanguage: string;
  micMode: "hold" | "tap" | "auto" | "handsfree";
  idleLockMinutes: number;
  setupDone: boolean;
  featurePicks: string[];
  theme: "system" | "dark" | "light";
  uiLanguage: string;
};

/** Settings as sent to the browser: provider keys are replaced by "is set"
 * flags and the VAPID private key is omitted. The hook secret stays — the
 * owner needs it to configure webhook senders. */
export type PublicSettings = Omit<Settings, "apiKey" | "sttApiKey" | "searchApiKey" | "vapidPrivateKey"> & {
  apiKey: "";
  sttApiKey: "";
  searchApiKey: "";
  apiKeySet: boolean;
  sttApiKeySet: boolean;
  searchApiKeySet: boolean;
};

export function toPublicSettings(s: Settings): PublicSettings {
  const pub: Partial<Settings> = { ...s };
  delete pub.vapidPrivateKey;
  return {
    ...(pub as Omit<Settings, "vapidPrivateKey">),
    apiKey: "",
    sttApiKey: "",
    searchApiKey: "",
    apiKeySet: Boolean(s.apiKey),
    sttApiKeySet: Boolean(s.sttApiKey),
    searchApiKeySet: Boolean(s.searchApiKey),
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
  if (patch.apiKey !== undefined) values.apiKey = encryptSecret(patch.apiKey);
  if (patch.model !== undefined) values.model = patch.model;
  if (patch.visionCapable !== undefined) values.visionCapable = patch.visionCapable;
  if (patch.toolCapable !== undefined) values.toolCapable = patch.toolCapable;
  if (patch.ttsVoice !== undefined) values.ttsVoice = patch.ttsVoice;
  if (patch.sttApiKey !== undefined) values.sttApiKey = encryptSecret(patch.sttApiKey);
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
  if (patch.searchProvider && ["ddg", "brave", "tavily"].includes(patch.searchProvider)) values.searchProvider = patch.searchProvider;
  if (patch.searchApiKey !== undefined) values.searchApiKey = encryptSecret(patch.searchApiKey);
  if (patch.imageEnhance !== undefined) values.imageEnhance = patch.imageEnhance;
  if (patch.imageSafety !== undefined) values.imageSafety = patch.imageSafety;
  if (patch.sttModel && ["whisper-tiny", "whisper-base", "whisper-small"].includes(patch.sttModel)) values.sttModel = patch.sttModel;
  if (patch.sttLanguage !== undefined) values.sttLanguage = patch.sttLanguage;
  if (patch.micMode && ["hold", "tap", "auto", "handsfree"].includes(patch.micMode)) values.micMode = patch.micMode;
  if (patch.idleLockMinutes !== undefined) values.idleLockMinutes = Math.max(0, Math.min(1440, Math.round(patch.idleLockMinutes)));
  if (patch.setupDone !== undefined) values.setupDone = patch.setupDone;
  if (patch.featurePicks !== undefined) values.featurePicks = JSON.stringify(patch.featurePicks);
  if (patch.theme && ["system", "dark", "light"].includes(patch.theme)) values.theme = patch.theme;
  if (patch.uiLanguage !== undefined) values.uiLanguage = patch.uiLanguage;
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
  searchProvider?: string;
  searchApiKey?: string;
  imageEnhance?: boolean;
  imageSafety?: boolean;
  sttModel?: string;
  sttLanguage?: string;
  micMode?: string;
  idleLockMinutes?: number;
  setupDone?: boolean;
  featurePicks?: string;
  theme?: string;
  uiLanguage?: string;
};

function safeDecrypt(v: string | undefined): string {
  try {
    return decryptSecret(v ?? "");
  } catch {
    // key rotated / tampered: treat as unset rather than crash every request
    return "";
  }
}

function parseList(v: string | undefined): string[] {
  try {
    const p = JSON.parse(v ?? "[]");
    return Array.isArray(p) ? p.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function pick<T extends string>(v: string | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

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
    apiKey: safeDecrypt(row.apiKey),
    model: row.model,
    visionCapable: row.visionCapable,
    toolCapable: row.toolCapable,
    ttsVoice: row.ttsVoice,
    sttApiKey: safeDecrypt(row.sttApiKey),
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
    searchProvider: pick(row.searchProvider, ["ddg", "brave", "tavily"] as const, "ddg"),
    searchApiKey: safeDecrypt(row.searchApiKey),
    imageEnhance: row.imageEnhance ?? true,
    imageSafety: row.imageSafety ?? true,
    sttModel: pick(row.sttModel, ["whisper-tiny", "whisper-base", "whisper-small"] as const, "whisper-base"),
    sttLanguage: row.sttLanguage || "en",
    micMode: pick(row.micMode, ["hold", "tap", "auto", "handsfree"] as const, "auto"),
    idleLockMinutes: row.idleLockMinutes ?? 0,
    setupDone: row.setupDone ?? false,
    featurePicks: parseList(row.featurePicks),
    theme: pick(row.theme, ["system", "dark", "light"] as const, "dark"),
    uiLanguage: row.uiLanguage || "en",
  };
}

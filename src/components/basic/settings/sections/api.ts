/** Shared types + fetch helpers for the /basic settings sections. Mirrors the
 * role of os/settings/sections/api.ts: sections and the SettingsView import
 * from here instead of re-declaring shapes. */

export type SettingsShape = {
  baseUrl: string;
  apiKey: string;
  model: string;
  visionCapable: boolean;
  toolCapable: boolean;
  codeExecution: boolean;
  ttsVoice: string;
  sttApiKey: string;
  location: string;
  embeddingsModel: string;
  imageMode: "programmatic" | "model";
  imageModel: string;
  videoModel: string;
  hookSecret: string;
  disabledSkills: string;
  rssFeeds: string[];
  /** Keys are write-only: GET returns "" plus these flags. */
  apiKeySet: boolean;
  sttApiKeySet: boolean;
};

export type ScheduledTaskShape = {
  id: number;
  name: string;
  kind: "digest" | "monitor";
  cron: string;
  prompt: string;
  enabled: boolean;
  lastRunAt: string | null;
  lastResult: string;
  hasAudio?: boolean;
};

export type SkillShape = { name: string; description: string };
export type DocShape = { id: number; name: string; size: number; chunkCount?: number };
export type UsageShape = {
  totals?: { requests?: number; promptTokens?: number; completionTokens?: number };
};

export type TopicId =
  | "provider"
  | "voice"
  | "feeds"
  | "skills"
  | "documents"
  | "gmail"
  | "telegram"
  | "agents"
  | "notifications"
  | "ops"
  | "webhooks"
  | "projects"
  | "personas"
  | "search"
  | "mcp"
  | "media"
  | "devices"
  | "security"
  | "appearance"
  | "system";

export type Dot = "ok" | "warn" | null;
export type Topic = { id: TopicId; label: string; sub: string; dot: Dot };
export type GmailStatus = "loading" | "connected" | "disconnected" | "error" | "unconfigured";

/** Parse a JSON body, tolerating empty / non-JSON responses. */
export async function readJson<T>(res: Response): Promise<T | null> {
  return (await res.json().catch(() => null)) as T | null;
}

export async function loadSettings(): Promise<(SettingsShape & { telegramConfigured?: boolean }) | null> {
  const res = await fetch("/api/settings");
  return res.ok ? readJson(res) : null;
}

export async function loadTasks(): Promise<ScheduledTaskShape[]> {
  const res = await fetch("/api/tasks");
  const body = await readJson<{ tasks?: ScheduledTaskShape[] }>(res);
  return body?.tasks ?? [];
}

export async function loadSkills(): Promise<{ skills: SkillShape[]; disabled: string[] }> {
  const res = await fetch("/api/skills");
  const body = await readJson<{ skills?: SkillShape[]; disabled?: string[] }>(res);
  return { skills: body?.skills ?? [], disabled: body?.disabled ?? [] };
}

export async function loadDocs(): Promise<DocShape[]> {
  const res = await fetch("/api/documents");
  const body = await readJson<{ documents?: DocShape[] }>(res);
  return body?.documents ?? [];
}

export async function loadUsage(): Promise<UsageShape | null> {
  const res = await fetch("/api/usage");
  return readJson<UsageShape>(res);
}

export async function loadPushPublicKey(): Promise<string> {
  const res = await fetch("/api/push");
  const body = await readJson<{ publicKey?: string }>(res);
  return body?.publicKey ?? "";
}

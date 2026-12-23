import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { providers } from "@/db/schema";
import { getSettings, updateSettings, type Settings } from "@/lib/settings";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { PROVIDER_KINDS, PROVIDER_PRESETS, type ProviderKind } from "@/lib/provider-presets";

export { PROVIDER_KINDS, PROVIDER_PRESETS, type ProviderKind };

export type Provider = {
  /** null for the virtual provider built from legacy settings. */
  id: number | null;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  apiKey: string;
  model: string;
  embeddingsModel: string;
  imageModel: string;
  videoModel: string;
  visionCapable: boolean;
  toolCapable: boolean;
  reasoningCapable: boolean;
  contextWindow: number;
  params: Record<string, unknown>;
};

/** Provider as sent to the browser: the key is write-only. */
export type PublicProvider = Omit<Provider, "id" | "apiKey"> & {
  id: number;
  apiKey: "";
  apiKeySet: boolean;
  active: boolean;
};

/** Create/update body. Every field optional on update; a blank apiKey on
 * update means "keep the stored key". */
export const ProviderInput = z.object({
  name: z.string().trim().min(1).max(128),
  kind: z.enum(PROVIDER_KINDS),
  baseUrl: z.string().trim().max(2048),
  apiKey: z.string().max(4096),
  model: z.string().trim().max(512),
  embeddingsModel: z.string().trim().max(512),
  imageModel: z.string().trim().max(512),
  videoModel: z.string().trim().max(512),
  visionCapable: z.boolean(),
  toolCapable: z.boolean(),
  reasoningCapable: z.boolean(),
  contextWindow: z.number().int().min(512).max(10_000_000),
  params: z.record(z.string(), z.unknown()),
});
export type ProviderInputShape = z.infer<typeof ProviderInput>;

type Row = typeof providers.$inferSelect;

function safeDecrypt(v: string): string {
  try {
    return decryptSecret(v);
  } catch (err) {
    console.error("[providers] decryptSecret failed (rotated key or corrupt value); treating as unset:", err instanceof Error ? err.message : err);
    return "";
  }
}

function fromRow(r: Row): Provider {
  return {
    id: r.id,
    name: r.name,
    kind: (PROVIDER_KINDS as readonly string[]).includes(r.kind) ? (r.kind as ProviderKind) : "other",
    baseUrl: r.baseUrl,
    apiKey: safeDecrypt(r.apiKey),
    model: r.model,
    embeddingsModel: r.embeddingsModel,
    imageModel: r.imageModel,
    videoModel: r.videoModel,
    visionCapable: r.visionCapable,
    toolCapable: r.toolCapable,
    reasoningCapable: r.reasoningCapable,
    contextWindow: r.contextWindow,
    params: r.params && typeof r.params === "object" && !Array.isArray(r.params) ? (r.params as Record<string, unknown>) : {},
  };
}

/** The pre-profiles single provider, read from the legacy settings columns. */
export function legacyProvider(s: Settings): Provider {
  return {
    id: null,
    name: "Default",
    kind: "other",
    baseUrl: s.baseUrl,
    apiKey: s.apiKey,
    model: s.model,
    embeddingsModel: s.embeddingsModel,
    imageModel: s.imageModel,
    videoModel: s.videoModel,
    visionCapable: s.visionCapable,
    toolCapable: s.toolCapable,
    reasoningCapable: false,
    contextWindow: 8192,
    params: {},
  };
}

export const PROVIDER_NOT_CONFIGURED =
  "AI provider is not configured. Open Settings and add a base URL, API key and model.";

/** True when a chat request can be sent: Ollama needs no key. */
export function isProviderConfigured(p: Provider): boolean {
  return Boolean(p.baseUrl && p.model && (p.apiKey || p.kind === "ollama"));
}

export function toPublicProvider(p: Provider & { id: number }, activeId: number | null): PublicProvider {
  return { ...p, apiKey: "", apiKeySet: Boolean(p.apiKey), active: p.id === activeId };
}

/** All profiles, oldest first. A missing table (pre-push deploy) reads as empty. */
export async function listProviders(): Promise<Array<Provider & { id: number }>> {
  try {
    const rows = await db.select().from(providers).orderBy(asc(providers.id));
    return rows.map((r) => fromRow(r) as Provider & { id: number });
  } catch {
    return [];
  }
}

export async function getProvider(id: number): Promise<(Provider & { id: number }) | null> {
  const rows = await db.select().from(providers).where(eq(providers.id, id));
  return rows[0] ? (fromRow(rows[0]) as Provider & { id: number }) : null;
}

/** The profile chat, embeddings, images and video use. Falls back to the
 * legacy settings fields while no profile exists; a missing or dangling
 * activeProviderId selects the first profile. */
export async function getActiveProvider(): Promise<Provider> {
  const s = await getSettings();
  const all = await listProviders();
  if (!all.length) return legacyProvider(s);
  return all.find((p) => p.id === s.activeProviderId) ?? all[0];
}

export async function setActiveProvider(id: number): Promise<void> {
  if (!(await getProvider(id))) throw new Error(`Provider ${id} not found`);
  await updateSettings({ activeProviderId: id });
}

/** Rejected profile input (bad base URL); routes map it to a 400. */
export class InvalidProviderError extends Error {}

function normalize(input: Partial<ProviderInputShape>): Partial<typeof providers.$inferInsert> {
  const values: Partial<typeof providers.$inferInsert> = { ...input };
  if (input.baseUrl !== undefined) {
    const baseUrl = input.baseUrl.trim().replace(/\/+$/, "");
    let url: URL;
    try {
      url = new URL(baseUrl);
    } catch {
      throw new InvalidProviderError(baseUrl ? "Base URL is not a valid http(s) URL" : "Base URL is required");
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new InvalidProviderError("Base URL must start with http:// or https://");
    }
    values.baseUrl = baseUrl;
  }
  if (input.apiKey) values.apiKey = encryptSecret(input.apiKey);
  return values;
}

/** Omitted fields take the column defaults; a blank base URL takes the kind's preset. */
export async function createProvider(
  input: Pick<ProviderInputShape, "name" | "kind"> & Partial<ProviderInputShape>,
): Promise<Provider & { id: number }> {
  const values = normalize({ ...input, baseUrl: input.baseUrl || PROVIDER_PRESETS[input.kind].baseUrl });
  const [row] = await db.insert(providers).values(values as typeof providers.$inferInsert).returning();
  return fromRow(row) as Provider & { id: number };
}

export async function updateProvider(
  id: number,
  patch: Partial<ProviderInputShape>,
): Promise<(Provider & { id: number }) | null> {
  const values = normalize(patch);
  if (!values.apiKey) delete values.apiKey; // write-only: blank keeps the stored key
  if (!Object.keys(values).length) return getProvider(id);
  const [row] = await db.update(providers).set(values).where(eq(providers.id, id)).returning();
  return row ? (fromRow(row) as Provider & { id: number }) : null;
}

/** Deleting the active profile clears the pointer, so the first remaining
 * profile (or the legacy settings) takes over. */
export async function deleteProvider(id: number): Promise<boolean> {
  const deleted = await db.delete(providers).where(eq(providers.id, id)).returning({ id: providers.id });
  if (!deleted.length) return false;
  const s = await getSettings();
  if (s.activeProviderId === id) await updateSettings({ activeProviderId: null });
  return true;
}

/** Persist a model pick for whatever provider is active (profile or legacy). */
export async function setActiveModel(model: string): Promise<void> {
  const active = await getActiveProvider();
  if (active.id === null) await updateSettings({ model });
  else await db.update(providers).set({ model }).where(eq(providers.id, active.id));
}

/** Generation parameters stored on a profile (`providers.params`), clamped to
 * provider-safe ranges. Unknown keys are dropped. */
export type GenParams = {
  temperature?: number;
  topP?: number;
  maxOutputTokens?: number;
  seed?: number;
  presencePenalty?: number;
  frequencyPenalty?: number;
};

const clamp = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;

export function genParams(raw: Record<string, unknown> | undefined): GenParams {
  const r = raw ?? {};
  const out: GenParams = {
    temperature: clamp(r.temperature, 0, 2),
    topP: clamp(r.topP, 0, 1),
    maxOutputTokens: r.maxOutputTokens === undefined ? undefined : Math.round(clamp(r.maxOutputTokens, 16, 200_000) ?? 0) || undefined,
    seed: typeof r.seed === "number" && Number.isInteger(r.seed) ? r.seed : undefined,
    presencePenalty: clamp(r.presencePenalty, -2, 2),
    frequencyPenalty: clamp(r.frequencyPenalty, -2, 2),
  };
  for (const k of Object.keys(out) as Array<keyof GenParams>) if (out[k] === undefined) delete out[k];
  return out;
}

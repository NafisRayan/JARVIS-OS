import { eq } from "drizzle-orm";
import { db } from "@/db";
import { DEFAULT_VOICE, KNOWN_VOICES } from "@/lib/voices";
import { PROVIDER_KINDS } from "@/lib/provider-presets";
import {
  events,
  generatedImages,
  memories,
  notes,
  personas,
  projects,
  providers,
  reminders,
  settings,
  todos,
} from "@/db/schema";

/** JSON backup/restore of user data (todos, notes, memories, events, generated
 * images, display settings). Secrets (API keys, OAuth tokens, VAPID) are
 * deliberately excluded. */

export type Backup = {
  version: 1;
  exportedAt: string;
  todos: Array<{ text: string; done: boolean }>;
  notes: Array<{ title: string; body: string }>;
  memories: Array<{ content: string; source: "user" | "agent" }>;
  events: Array<{ title: string; startAt: string; notes: string }>;
  reminders: Array<{ text: string; dueAt: string }>;
  images?: Array<{
    prompt: string;
    mode: "programmatic" | "model";
    mime: string;
    data: string;
    createdAt?: string;
  }>;
  /** Provider profiles WITHOUT api keys; `active` marks the active one. */
  providers?: Array<{
    name: string;
    kind: string;
    baseUrl: string;
    model: string;
    embeddingsModel: string;
    imageModel: string;
    videoModel: string;
    visionCapable: boolean;
    toolCapable: boolean;
    reasoningCapable: boolean;
    contextWindow: number;
    params: Record<string, unknown>;
    active: boolean;
  }>;
  /** Projects + personas (no secrets). Optional: older backups lack them. */
  projects?: Array<{ name: string; systemPrompt: string; personaName?: string | null }>;
  personas?: Array<{ name: string; avatar: string; systemPrompt: string; ttsVoice: string; memoryScope: "shared" | "own" }>;
  settings: {
    baseUrl: string;
    model: string;
    ttsVoice: string;
    location: string;
    rssFeeds: string[];
    imageMode: string;
    imageModel: string;
    videoModel?: string;
    embeddingsModel: string;
  };
};

export async function exportBackup(): Promise<Backup> {
  // Generated VIDEOS are deliberately NOT backed up: a single clip is tens of
  // MB (raw bytes, worse as base64), physically impossible to ship — Vercel's
  // serverless request body limit is ~4.5 MB, so the restore POST would fail
  // outright. Regenerate videos instead; do not "fix" this without solving
  // delivery of payloads that size.
  const [todoRows, noteRows, memoryRows, eventRows, reminderRows, settingRows] = await Promise.all([
    db.select().from(todos),
    db.select().from(notes),
    db.select().from(memories),
    db.select().from(events),
    db.select().from(reminders),
    db.select().from(settings),
  ]);
  const s = settingRows[0];
  // generated_images may not exist yet on a deployed DB until `drizzle-kit
  // push` runs — degrade to omitting the field instead of failing the whole
  // export (same degradation pattern as bootstrap.ts).
  let images: Backup["images"];
  try {
    const imageRows = await db
      .select({
        prompt: generatedImages.prompt,
        mode: generatedImages.mode,
        mime: generatedImages.mime,
        data: generatedImages.data,
        createdAt: generatedImages.createdAt,
      })
      .from(generatedImages)
      .orderBy(generatedImages.id);
    images = imageRows.map((r) => ({
      prompt: r.prompt,
      mode: r.mode,
      mime: r.mime,
      data: r.data,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch {
    // table missing (pre-push deployment) — omit images from the backup
  }
  // providers may not exist yet either (pre-push) — same degradation.
  let providerList: Backup["providers"];
  try {
    const rows = await db.select().from(providers).orderBy(providers.id);
    const activeId = rows.some((r) => r.id === s?.activeProviderId) ? s?.activeProviderId : rows[0]?.id;
    // apiKey deliberately not copied into the backup: secrets stay server-side.
    providerList = rows.map((r) => ({
      name: r.name,
      kind: r.kind,
      baseUrl: r.baseUrl,
      model: r.model,
      embeddingsModel: r.embeddingsModel,
      imageModel: r.imageModel,
      videoModel: r.videoModel,
      visionCapable: r.visionCapable,
      toolCapable: r.toolCapable,
      reasoningCapable: r.reasoningCapable,
      contextWindow: r.contextWindow,
      params: (r.params ?? {}) as Record<string, unknown>,
      active: r.id === activeId,
    }));
  } catch {
    // table missing (pre-push deployment) — omit providers from the backup
  }
  let projectList: Backup["projects"];
  let personaList: Backup["personas"];
  try {
    const pr = await db.select().from(personas).orderBy(personas.id);
    const pj = await db.select().from(projects).orderBy(projects.id);
    personaList = pr.map((p) => ({ name: p.name, avatar: p.avatar, systemPrompt: p.systemPrompt, ttsVoice: p.ttsVoice, memoryScope: p.memoryScope }));
    projectList = pj.map((p) => ({ name: p.name, systemPrompt: p.systemPrompt, personaName: pr.find((x) => x.id === p.personaId)?.name ?? null }));
  } catch {
    // tables missing (pre-push) — omit
  }
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    ...(projectList ? { projects: projectList } : {}),
    ...(personaList ? { personas: personaList } : {}),
    todos: todoRows.map((r) => ({ text: r.text, done: r.done })),
    notes: noteRows.map((r) => ({ title: r.title, body: r.body })),
    memories: memoryRows.map((r) => ({ content: r.content, source: r.source as "user" | "agent" })),
    events: eventRows.map((r) => ({ title: r.title, startAt: r.startAt, notes: r.notes })),
    reminders: reminderRows.map((r) => ({ text: r.text, dueAt: r.dueAt.toISOString() })),
    ...(images ? { images } : {}),
    ...(providerList ? { providers: providerList } : {}),
    settings: s
      ? {
          baseUrl: s.baseUrl,
          model: s.model,
          ttsVoice: s.ttsVoice,
          location: s.location,
          rssFeeds: JSON.parse(s.rssFeeds || "[]") as string[],
          imageMode: s.imageMode,
          imageModel: s.imageModel,
          videoModel: s.videoModel,
          embeddingsModel: s.embeddingsModel,
        }
      : {
          baseUrl: "",
          model: "",
          ttsVoice: "bm_daniel",
          location: "",
          rssFeeds: [],
          imageMode: "programmatic",
          imageModel: "",
          embeddingsModel: "",
        },
  };
}

/** Replace current user data with the backup contents. Returns row counts. */
function assertBackupArray(name: string, value: unknown): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`backup.${name} must be an array`);
  return value;
}

function assertShape(
  name: string,
  items: unknown[],
  check: (item: Record<string, unknown>) => boolean,
): Record<string, unknown>[] {
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (typeof item !== "object" || item === null || !check(item as Record<string, unknown>)) {
      throw new Error(`backup.${name}[${i}] is malformed`);
    }
  }
  return items as Record<string, unknown>[];
}

const isNonEmptyString = (v: unknown) => typeof v === "string" && v.trim().length > 0;

/** Validate every collection BEFORE touching the database, so a malformed
 * backup can never leave the user with data deleted and nothing restored. */
function validateBackup(backup: Backup) {
  const todos = assertShape(
    "todos",
    assertBackupArray("todos", backup.todos),
    (t) => isNonEmptyString(t.text),
  );
  const notes = assertShape(
    "notes",
    assertBackupArray("notes", backup.notes),
    (n) => isNonEmptyString(n.title),
  );
  const memories = assertShape(
    "memories",
    assertBackupArray("memories", backup.memories),
    (m) => isNonEmptyString(m.content),
  );
  const events = assertShape(
    "events",
    assertBackupArray("events", backup.events),
    (e) =>
      isNonEmptyString(e.title) &&
      isNonEmptyString(e.startAt) &&
      !isNaN(Date.parse(e.startAt as string)),
  );
  const reminders = assertShape(
    "reminders",
    assertBackupArray("reminders", backup.reminders),
    (r) =>
      isNonEmptyString(r.text) &&
      isNonEmptyString(r.dueAt) &&
      !isNaN(Date.parse(r.dueAt as string)),
  );
  // Optional field: absent in legacy backups (pre-images) → empty array, no wipe.
  const images = assertShape(
    "images",
    assertBackupArray("images", backup.images),
    (i) =>
      isNonEmptyString(i.prompt) &&
      isNonEmptyString(i.mime) &&
      isNonEmptyString(i.data) &&
      (i.mode === "programmatic" || i.mode === "model"),
  );
  const providerRows = assertShape(
    "providers",
    assertBackupArray("providers", backup.providers),
    (p) => isNonEmptyString(p.name) && typeof p.baseUrl === "string",
  );
  return { todos, notes, memories, events, reminders, images, providers: providerRows };
}

export async function importBackup(backup: Backup): Promise<{ counts: Record<string, number> }> {
  const { apiKey } = (await db.select().from(settings))[0] ?? { apiKey: "" };
  const valid = validateBackup(backup);
  // Backups never carry provider keys: keep each stored key for the profile
  // with the same name + base URL, so a restore doesn't log the owner out.
  const storedKeys = new Map<string, string>();
  // Guard generated_images restoration on table existence (pre-push deploys).
  let restoreImages = Array.isArray(backup.images);
  if (restoreImages) {
    try {
      await db.select({ id: generatedImages.id }).from(generatedImages).limit(1);
    } catch {
      restoreImages = false;
    }
  }
  // Restore profiles only when the backup carries them AND the table exists:
  // a pre-push deploy skips them instead of failing the whole restore.
  let restoreProviders = Array.isArray(backup.providers);
  if (restoreProviders) {
    try {
      for (const r of await db.select().from(providers)) storedKeys.set(JSON.stringify([r.name, r.baseUrl]), r.apiKey);
    } catch {
      restoreProviders = false;
    }
  }
  let activeProviderId: number | null | undefined;
  // Projects/personas restore only when their tables exist (post-push).
  let restoreContexts = Array.isArray(backup.projects) || Array.isArray(backup.personas);
  if (restoreContexts) {
    try {
      await db.select({ id: projects.id }).from(projects).limit(1);
      await db.select({ id: personas.id }).from(personas).limit(1);
    } catch {
      restoreContexts = false;
    }
  }

  await db.transaction(async (tx) => {
    await tx.delete(todos);
    await tx.delete(notes);
    await tx.delete(memories);
    await tx.delete(events);
    await tx.delete(reminders);

    if (valid.todos.length) {
      await tx.insert(todos).values(valid.todos.map((t) => ({ text: t.text as string, done: !!t.done })));
    }
    if (valid.notes.length) {
      await tx
        .insert(notes)
        .values(valid.notes.map((n) => ({ title: n.title as string, body: (n.body as string) ?? "" })));
    }
    if (valid.memories.length) {
      await tx.insert(memories).values(
        valid.memories.map((m) => ({
          content: m.content as string,
          source: m.source === "agent" ? ("agent" as const) : ("user" as const),
        })),
      );
    }
    if (valid.events.length) {
      await tx.insert(events).values(
        valid.events.map((e) => ({
          title: e.title as string,
          startAt: e.startAt as string,
          notes: (e.notes as string) ?? "",
        })),
      );
    }
    if (valid.reminders.length) {
      await tx.insert(reminders).values(
        valid.reminders.map((r) => ({
          text: r.text as string,
          dueAt: new Date(r.dueAt as string),
          fired: false,
        })),
      );
    }
    // Only when the backup actually carries images — legacy backups (field
    // absent) must not wipe generated_images with nothing to restore.
    if (restoreImages) {
      await tx.delete(generatedImages);
      if (valid.images.length) {
        await tx.insert(generatedImages).values(
          valid.images.map((i) => ({
            prompt: i.prompt as string,
            mode: i.mode as "programmatic" | "model",
            mime: i.mime as string,
            data: i.data as string,
            createdAt:
              typeof i.createdAt === "string" && !isNaN(Date.parse(i.createdAt))
                ? new Date(i.createdAt)
                : new Date(),
          })),
        );
      }
    }
    // Only when the backup carries profiles (legacy backups keep the table)
    // and the table exists.
    if (restoreProviders) {
      await tx.delete(providers);
      activeProviderId = null;
      for (const p of valid.providers) {
        const kind = PROVIDER_KINDS.find((k) => k === p.kind) ?? "other";
        const baseUrl = (p.baseUrl as string).replace(/\/+$/, "");
        const [row] = await tx
          .insert(providers)
          .values({
            name: p.name as string,
            kind,
            baseUrl,
            apiKey: storedKeys.get(JSON.stringify([p.name, baseUrl])) ?? "",
            model: typeof p.model === "string" ? p.model : "",
            embeddingsModel: typeof p.embeddingsModel === "string" ? p.embeddingsModel : "",
            imageModel: typeof p.imageModel === "string" ? p.imageModel : "",
            videoModel: typeof p.videoModel === "string" ? p.videoModel : "",
            visionCapable: p.visionCapable === true,
            toolCapable: p.toolCapable !== false,
            reasoningCapable: p.reasoningCapable === true,
            contextWindow:
              typeof p.contextWindow === "number" && Number.isInteger(p.contextWindow) && p.contextWindow > 0
                ? p.contextWindow
                : 8192,
            params:
              p.params && typeof p.params === "object" && !Array.isArray(p.params)
                ? (p.params as Record<string, unknown>)
                : {},
          })
          .returning({ id: providers.id });
        if (p.active === true) activeProviderId = row.id;
      }
    }
    if (activeProviderId !== undefined) {
      await tx.update(settings).set({ activeProviderId }).where(eq(settings.id, 1));
    }
    if (restoreContexts && Array.isArray(backup.personas)) {
      await tx.update(projects).set({ personaId: null });
      await tx.delete(personas);
      for (const p of backup.personas) {
        if (!p || typeof p.name !== "string" || !p.name.trim()) continue;
        await tx.insert(personas).values({
          name: p.name.slice(0, 64),
          avatar: typeof p.avatar === "string" ? p.avatar.slice(0, 16) : "",
          systemPrompt: typeof p.systemPrompt === "string" ? p.systemPrompt : "",
          ttsVoice: typeof p.ttsVoice === "string" ? p.ttsVoice : "",
          memoryScope: p.memoryScope === "own" ? "own" : "shared",
        });
      }
    }
    if (restoreContexts && Array.isArray(backup.projects)) {
      const byName = new Map((await tx.select().from(personas)).map((p) => [p.name, p.id]));
      await tx.delete(projects);
      for (const p of backup.projects) {
        if (!p || typeof p.name !== "string" || !p.name.trim()) continue;
        await tx.insert(projects).values({
          name: p.name.slice(0, 128),
          systemPrompt: typeof p.systemPrompt === "string" ? p.systemPrompt : "",
          personaId: p.personaName ? (byName.get(p.personaName) ?? null) : null,
        });
      }
    }
    if (backup.settings) {
      const s = backup.settings;
      await tx
        .update(settings)
        .set({
          baseUrl: s.baseUrl ?? "",
          model: s.model ?? "",
          ttsVoice: KNOWN_VOICES.has(s.ttsVoice ?? "") ? (s.ttsVoice as string) : DEFAULT_VOICE,
          location: s.location ?? "",
          rssFeeds: JSON.stringify(Array.isArray(s.rssFeeds) ? s.rssFeeds : []),
          imageMode: s.imageMode === "model" ? "model" : "programmatic",
          imageModel: s.imageModel ?? "",
          videoModel: s.videoModel ?? "",
          embeddingsModel: s.embeddingsModel ?? "",
          apiKey, // never overwritten — secrets stay server-side
          updatedAt: new Date(),
        })
        .where(eq(settings.id, 1));
    }
  });
  return {
    counts: {
      todos: valid.todos.length,
      notes: valid.notes.length,
      memories: valid.memories.length,
      events: valid.events.length,
      reminders: valid.reminders.length,
    },
  };
}


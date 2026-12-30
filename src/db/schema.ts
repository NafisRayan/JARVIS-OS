import { pgTable, text, integer, boolean, serial, timestamp, jsonb, customType, index } from "drizzle-orm/pg-core";

/** Postgres bytea. Prefer for large binary payloads: no base64 amplification,
 * range-servable, and normalized to a Buffer on read for every driver
 * (PGlite returns Uint8Array; postgres.js returns Buffer). */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
  fromDriver(value: Buffer) {
    return Buffer.from(value);
  },
});

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  baseUrl: text("base_url").notNull().default(""),
  apiKey: text("api_key").notNull().default(""),
  model: text("model").notNull().default(""),
  visionCapable: boolean("vision_capable").notNull().default(false),
  toolCapable: boolean("tool_capable").notNull().default(true),
  ttsVoice: text("tts_voice").notNull().default("bm_daniel"),
  sttApiKey: text("stt_api_key").notNull().default(""),
  codeExecution: boolean("code_execution").notNull().default(false),
  rssFeeds: text("rss_feeds")
    .notNull()
    .default(
      JSON.stringify([
        "https://feeds.bbci.co.uk/news/world/rss.xml",
        "https://www.theguardian.com/world/rss",
        "https://feeds.arstechnica.com/arstechnica/index",
        "https://feeds.npr.org/1001/rss.xml",
      ]),
    ),
  location: text("location").notNull().default(""),
  embeddingsModel: text("embeddings_model").notNull().default(""),
  imageMode: text("image_mode", { enum: ["programmatic", "model"] }).notNull().default("programmatic"),
  imageModel: text("image_model").notNull().default(""),
  videoModel: text("video_model").notNull().default(""),
  hookSecret: text("hook_secret").notNull().default(""),
  vapidPublicKey: text("vapid_public_key").notNull().default(""),
  vapidPrivateKey: text("vapid_private_key").notNull().default(""),
  disabledSkills: text("disabled_skills").notNull().default("[]"),
  // Active provider profile (providers.id). Null, or a dangling id, means
  // "first profile" — or the legacy fields above when no profiles exist.
  activeProviderId: integer("active_provider_id"),
  // --- OGAM parity settings ---
  searchProvider: text("search_provider", { enum: ["ddg", "brave", "tavily"] }).notNull().default("ddg"),
  searchApiKey: text("search_api_key").notNull().default(""),
  imageEnhance: boolean("image_enhance").notNull().default(true),
  imageSafety: boolean("image_safety").notNull().default(true),
  sttModel: text("stt_model", { enum: ["whisper-tiny", "whisper-base", "whisper-small"] }).notNull().default("whisper-base"),
  sttLanguage: text("stt_language").notNull().default("en"),
  micMode: text("mic_mode", { enum: ["hold", "tap", "auto", "handsfree"] }).notNull().default("auto"),
  idleLockMinutes: integer("idle_lock_minutes").notNull().default(0),
  setupDone: boolean("setup_done").notNull().default(false),
  featurePicks: text("feature_picks").notNull().default("[]"),
  /** Unused since the app became dark only. Kept so no migration drops a column. */
  theme: text("theme", { enum: ["system", "dark", "light"] }).notNull().default("dark"),
  uiLanguage: text("ui_language").notNull().default("en"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** Provider profiles: several OpenAI-compatible endpoints, one active at a
 * time (settings.activeProviderId). The legacy provider columns on settings
 * stay as the fallback while this table is empty, and for old backups. */
export const providers = pgTable("providers", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["openai", "openrouter", "ollama", "groq", "other"] }).notNull().default("other"),
  baseUrl: text("base_url").notNull().default(""),
  apiKey: text("api_key").notNull().default(""),
  model: text("model").notNull().default(""),
  embeddingsModel: text("embeddings_model").notNull().default(""),
  imageModel: text("image_model").notNull().default(""),
  videoModel: text("video_model").notNull().default(""),
  visionCapable: boolean("vision_capable").notNull().default(false),
  toolCapable: boolean("tool_capable").notNull().default(true),
  reasoningCapable: boolean("reasoning_capable").notNull().default(false),
  contextWindow: integer("context_window").notNull().default(8192),
  // Generation params (temperature, top_p, ...) — consumed by Task 2.1.
  params: jsonb("params").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  role: text("role", { enum: ["user", "assistant"] }).notNull(),
  content: text("content").notNull(),
  parts: jsonb("parts"), // AI SDK UIMessage JSON (null for legacy rows)
  // Regenerate/edit variants: a variant row points at the message it replaces.
  variantOf: integer("variant_of"),
  selected: boolean("selected").notNull().default(true),
  conversationId: integer("conversation_id"),
  meta: jsonb("meta"), // generation stats (gen-meta.ts)
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  index("messages_conversation_idx").on(t.conversationId),
  index("messages_created_at_idx").on(t.createdAt),
]);

export const notes = pgTable("notes", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const todos = pgTable("todos", {
  id: serial("id").primaryKey(),
  text: text("text").notNull(),
  done: boolean("done").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const events = pgTable("events", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  startAt: text("start_at").notNull(), // ISO 8601 datetime
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const gmailTokens = pgTable("gmail_tokens", {
  id: integer("id").primaryKey().default(1),
  accessToken: text("access_token").notNull().default(""),
  refreshToken: text("refresh_token").notNull().default(""),
  expiry: timestamp("expiry", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const emailCache = pgTable("email_cache", {
  id: serial("id").primaryKey(),
  gmailId: text("gmail_id").notNull().unique(),
  fromAddr: text("from_addr").notNull(),
  subject: text("subject").notNull(),
  snippet: text("snippet").notNull().default(""),
  date: text("date").notNull().default(""),
});

export const memories = pgTable("memories", {
  id: serial("id").primaryKey(),
  content: text("content").notNull(),
  source: text("source", { enum: ["user", "agent"] }).notNull().default("agent"),
  personaId: integer("persona_id"), // null = shared/global memory
  embedding: jsonb("embedding"), // float[] when an embeddings model is configured
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  index("memories_persona_idx").on(t.personaId),
]);

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent").notNull().default(""),
  deviceId: integer("device_id"), // paired device that subscribed (devices.id)
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const documents = pgTable("documents", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  mime: text("mime").notNull().default("text/plain"),
  size: integer("size").notNull().default(0),
  projectId: integer("project_id"), // null = global knowledge
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const documentChunks = pgTable("document_chunks", {
  id: serial("id").primaryKey(),
  documentId: integer("document_id")
    .notNull()
    .references(() => documents.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  embedding: jsonb("embedding"), // float[]; null until an embeddings model is set
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  index("document_chunks_doc_idx").on(t.documentId),
]);

export const usageLog = pgTable("usage_log", {
  id: serial("id").primaryKey(),
  route: text("route").notNull(),
  model: text("model").notNull().default(""),
  promptTokens: integer("prompt_tokens").notNull().default(0),
  completionTokens: integer("completion_tokens").notNull().default(0),
  durationMs: integer("duration_ms").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  index("usage_log_created_at_idx").on(t.createdAt),
]);

export const scheduledTasks = pgTable("scheduled_tasks", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  // digest: composed briefing (news/todos/events/notes) · monitor: state check vs memory
  kind: text("kind", { enum: ["digest", "monitor"] }).notNull().default("digest"),
  cron: text("cron").notNull().default("0 13 * * *"), // 5-field cron, UTC
  prompt: text("prompt").notNull().default(""), // optional extra instructions
  enabled: boolean("enabled").notNull().default(true),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastResult: text("last_result").notNull().default(""),
  lastAudio: text("last_audio"), // base64 WAV of the spoken digest (audio briefings)
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const reminders = pgTable("reminders", {
  id: serial("id").primaryKey(),
  text: text("text").notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  fired: boolean("fired").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  index("reminders_due_idx").on(t.fired, t.dueAt),
]);

export const automationRules = pgTable("automation_rules", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  whenText: text("when_text").notNull(), // natural-language trigger condition
  thenText: text("then_text").notNull(), // natural-language action for the agent
  // Optional webhook source (see hook_events.source): when an event with this
  // source arrives, the rule runs immediately instead of waiting for cron.
  triggerSource: text("trigger_source"),
  enabled: boolean("enabled").notNull().default(true),
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  lastResult: text("last_result").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** One row per automation-rule execution (cron or webhook-triggered), so the
 * UI can show why/when a rule fired and what it did. */
export const automationRuns = pgTable("automation_runs", {
  id: serial("id").primaryKey(),
  ruleId: integer("rule_id")
    .notNull()
    .references(() => automationRules.id, { onDelete: "cascade" }),
  ok: boolean("ok").notNull(),
  result: text("result").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  index("automation_runs_rule_idx").on(t.ruleId),
]);

/** Per-chat conversation memory for the Telegram bridge: the last N turns are
 * threaded into the agent prompt so the bot keeps context across messages. */
export const telegramSessions = pgTable("telegram_sessions", {
  chatId: text("chat_id").primaryKey(),
  history: jsonb("history").notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const hookEvents = pgTable("hook_events", {
  id: serial("id").primaryKey(),
  source: text("source").notNull().default("generic"),
  payload: jsonb("payload").notNull(),
  processed: boolean("processed").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  index("hook_events_source_created_idx").on(t.source, t.createdAt),
]);

export const generatedImages = pgTable("generated_images", {
  id: serial("id").primaryKey(),
  prompt: text("prompt").notNull(),
  mode: text("mode", { enum: ["programmatic", "model"] }).notNull(),
  mime: text("mime").notNull(), // image/svg+xml or image/png
  data: text("data").notNull(), // svg markup or base64
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const generatedVideos = pgTable("generated_videos", {
  id: serial("id").primaryKey(),
  prompt: text("prompt").notNull(),
  model: text("model").notNull(), // provider model used, e.g. sora-2
  seconds: text("seconds").notNull().default(""), // provider duration label, e.g. "4"
  mime: text("mime").notNull(), // video/mp4
  // Canonical storage is raw bytes (no base64 amplification, range-servable).
  // `data` (base64 text) is LEGACY: rows written before the bytes column keep
  // their payload there; new writes store bytes and leave data empty.
  bytes: bytea("bytes"),
  data: text("data").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** Video jobs still running on the provider after the tool gave up waiting.
 * check_video resumes these and promotes finished clips into generated_videos. */
export const videoJobs = pgTable("video_jobs", {
  id: serial("id").primaryKey(),
  jobId: text("job_id").notNull(), // provider job id
  prompt: text("prompt").notNull(),
  model: text("model").notNull(),
  seconds: text("seconds").notNull().default(""),
  size: text("size").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

/* ---------------- OGAM parity tables ---------------- */

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  systemPrompt: text("system_prompt").notNull().default(""),
  providerId: integer("provider_id"),
  personaId: integer("persona_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const conversations = pgTable("conversations", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id"),
  personaId: integer("persona_id"),
  title: text("title").notNull().default("New chat"),
  pinned: boolean("pinned").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const personas = pgTable("personas", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  avatar: text("avatar").notNull().default(""),
  systemPrompt: text("system_prompt").notNull().default(""),
  ttsVoice: text("tts_voice").notNull().default(""),
  providerId: integer("provider_id"),
  memoryScope: text("memory_scope", { enum: ["shared", "own"] }).notNull().default("shared"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const mcpServers = pgTable("mcp_servers", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  transport: text("transport", { enum: ["http", "sse"] }).notNull().default("http"),
  url: text("url").notNull(),
  headers: text("headers").notNull().default(""), // encrypted JSON (crypto.ts)
  oauth: text("oauth").notNull().default(""), // encrypted JSON tokens
  enabled: boolean("enabled").notNull().default(true),
  writeTools: text("write_tools").notNull().default("[]"), // JSON string[] needing approval
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const films = pgTable("films", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  scenes: jsonb("scenes").notNull().default([]), // [{prompt, durationSec, videoId?, jobId?, error?}]
  status: text("status", { enum: ["pending", "partial", "done", "failed"] }).notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const devices = pgTable("devices", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().default("Device"),
  ua: text("ua").notNull().default(""),
  sessionHash: text("session_hash").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
  lastSeen: timestamp("last_seen", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const pairCodes = pgTable("pair_codes", {
  code: text("code").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const inboxItems = pgTable("inbox_items", {
  id: serial("id").primaryKey(),
  kind: text("kind", { enum: ["text", "url", "image", "file"] }).notNull(),
  content: text("content").notNull().default(""),
  name: text("name").notNull().default(""),
  mime: text("mime").notNull().default(""),
  blob: bytea("blob"),
  fromDeviceId: integer("from_device_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
});

export const authState = pgTable("auth_state", {
  id: integer("id").primaryKey().default(1),
  failures: integer("failures").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  lockCount: integer("lock_count").notNull().default(0),
});

export const webauthnCredentials = pgTable("webauthn_credentials", {
  id: text("id").primaryKey(), // base64url credential id
  publicKey: text("public_key").notNull(), // base64 SPKI
  alg: integer("alg").notNull(), // -7 ES256, -257 RS256
  counter: integer("counter").notNull().default(0),
  name: text("name").notNull().default("Passkey"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const authChallenges = pgTable("auth_challenges", {
  challenge: text("challenge").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const codingWorkspaces = pgTable("coding_workspaces", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  sandboxName: text("sandbox_name").notNull().unique(),
  sandboxId: text("sandbox_id"),
  snapshotId: text("snapshot_id"),
  runtime: text("runtime").notNull().default("node24"),
  status: text("status", { enum: ["idle", "running", "stopped", "error", "waiting-approval"] }).notNull().default("idle"),
  approvalMode: text("approval_mode", { enum: ["safe", "auto", "strict"] }).notNull().default("safe"),
  /** Execution substrate for the agent + workspace ops: "sandbox" runs in a
   * Vercel Sandbox VM; "host" runs on the machine hosting the app (local PC,
   * VPS, phone). */
  runtimeMode: text("runtime_mode", { enum: ["sandbox", "host"] }).notNull().default("sandbox"),
  previewPort: integer("preview_port").notNull().default(3000),
  previewUrl: text("preview_url"),
  sessionId: text("session_id"),
  checkpoint: jsonb("checkpoint"),
  /** Approval cards pending a user decision while a strict-mode turn is
   * suspended: [{ approvalId, toolCallId, name, input }]. */
  pendingApproval: jsonb("pending_approval").$type<
    { approvalId: string; toolCallId: string; name: string; input: unknown }[]
  >(),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  index("coding_workspaces_updated_idx").on(t.updatedAt),
]);

export const codingMessages = pgTable("coding_messages", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id")
    .notNull()
    .references(() => codingWorkspaces.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["user", "assistant", "system"] }).notNull(),
  content: text("content").notNull().default(""),
  events: jsonb("events"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  index("coding_messages_workspace_idx").on(t.workspaceId, t.createdAt),
]);

export type BrowserPendingAction = {
  actionId: string;
  kind: "approval" | "human";
  tool: string;
  reason: string;
  input: Record<string, unknown>;
  /** Element the user approved acting on, to re-check after a page reload. */
  target?: { ref: string; role: string; name: string; tag: string; type?: string; href?: string };
  /** Digest of the URL and form values at approval time (no raw values stored). */
  pageState?: string;
  /** The exact browser page the action was proposed on. */
  pageId?: string;
  createdAt: string;
};

export const browserSessions = pgTable("browser_sessions", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  runtimeMode: text("runtime_mode", { enum: ["host", "cloud"] }).notNull().default("host"),
  approvalMode: text("approval_mode", { enum: ["safe", "auto", "strict"] }).notNull().default("safe"),
  status: text("status", {
    enum: ["idle", "running", "waiting-approval", "waiting-human", "stopped", "error"],
  })
    .notNull()
    .default("idle"),
  currentUrl: text("current_url"),
  pageTitle: text("page_title"),
  lastScreenshot: text("last_screenshot"),
  /** Id of the `lastScreenshot` view, as `<page id>:<screenshot id>`. Null once something has acted on
   * the page since. Manual input must name this view, or it is refused. */
  screenshotPageId: text("screenshot_page_id"),
  pendingAction: jsonb("pending_action").$type<BrowserPendingAction | null>(),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  index("browser_sessions_updated_idx").on(t.updatedAt),
]);

export const browserMessages = pgTable("browser_messages", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id")
    .notNull()
    .references(() => browserSessions.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["user", "assistant", "system"] }).notNull(),
  content: text("content").notNull().default(""),
  events: jsonb("events"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  index("browser_messages_session_idx").on(t.sessionId, t.createdAt),
]);

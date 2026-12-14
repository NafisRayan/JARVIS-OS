import { pgTable, text, integer, boolean, serial, timestamp, jsonb, customType } from "drizzle-orm/pg-core";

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
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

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
  embedding: jsonb("embedding"), // float[] when an embeddings model is configured
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const documents = pgTable("documents", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  mime: text("mime").notNull().default("text/plain"),
  size: integer("size").notNull().default(0),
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
});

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
});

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
});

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
});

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
});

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

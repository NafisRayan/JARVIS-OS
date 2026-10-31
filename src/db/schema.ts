import { pgTable, text, integer, boolean, serial, timestamp, jsonb } from "drizzle-orm/pg-core";

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  baseUrl: text("base_url").notNull().default(""),
  apiKey: text("api_key").notNull().default(""),
  model: text("model").notNull().default(""),
  visionCapable: boolean("vision_capable").notNull().default(false),
  toolCapable: boolean("tool_capable").notNull().default(true),
  ttsVoice: text("tts_voice").notNull().default("en-GB-RyanNeural"),
  sttApiKey: text("stt_api_key").notNull().default(""),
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
  updatedAt: timestamp("updated_at", { withTimezone: true })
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

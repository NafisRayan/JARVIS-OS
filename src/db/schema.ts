import {
  sqliteTable,
  text,
  integer,
} from "drizzle-orm/sqlite-core";

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey().default(1),
  baseUrl: text("base_url").notNull().default(""),
  apiKey: text("api_key").notNull().default(""),
  model: text("model").notNull().default(""),
  visionCapable: integer("vision_capable", { mode: "boolean" })
    .notNull()
    .default(false),
  toolCapable: integer("tool_capable", { mode: "boolean" })
    .notNull()
    .default(true),
  ttsVoice: text("tts_voice").notNull().default("en-GB-RyanNeural"),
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
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const messages = sqliteTable("messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  role: text("role", { enum: ["user", "assistant"] }).notNull(),
  content: text("content").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const notes = sqliteTable("notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const todos = sqliteTable("todos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  text: text("text").notNull(),
  done: integer("done", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
  completedAt: integer("completed_at", { mode: "timestamp" }),
});

export const events = sqliteTable("events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  startAt: text("start_at").notNull(), // ISO 8601 datetime
  notes: text("notes").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const gmailTokens = sqliteTable("gmail_tokens", {
  id: integer("id").primaryKey().default(1),
  accessToken: text("access_token").notNull().default(""),
  refreshToken: text("refresh_token").notNull().default(""),
  expiry: integer("expiry", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const emailCache = sqliteTable("email_cache", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gmailId: text("gmail_id").notNull().unique(),
  fromAddr: text("from_addr").notNull(),
  subject: text("subject").notNull(),
  snippet: text("snippet").notNull().default(""),
  date: text("date").notNull().default(""),
});

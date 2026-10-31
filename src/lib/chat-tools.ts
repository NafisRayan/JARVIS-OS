import { tool } from "ai";
import { z } from "zod";
import { fetchFeeds } from "@/lib/tools/news";
import { webSearch, fetchPageText } from "@/lib/tools/search";
import { generateQuiz } from "@/lib/tools/quiz";
import {
  addNote,
  searchNotes,
  addTodo,
  completeTodo,
  listTodos,
  addEvent,
  listEvents,
} from "@/lib/tools/personal";
import {
  listRecentEmails,
  readEmail,
  createDraft,
  isConnected,
} from "@/lib/tools/gmail";
import { getSettings } from "@/lib/settings";
import type { Quiz } from "@/lib/tools/quiz";

async function requireGmail() {
  if (!(await isConnected())) {
    throw new Error("Gmail is not connected. Connect it in Settings.");
  }
}

/* AI SDK tools for JARVIS. Each returns a string/JSON result that the model
 * relays; make_quiz returns structured output the client renders as an
 * interactive widget. */
export function createJarvisTools() {
  return {
    get_news: tool({
      description: "Fetch the latest news headlines from the user's RSS feeds.",
      inputSchema: z.object({
        count: z.number().min(1).max(20).default(10),
      }),
      execute: async ({ count }) => {
        const settings = await getSettings();
        const items = await fetchFeeds(settings.rssFeeds, count);
        if (!items.length) return { error: "No headlines available right now." };
        return { items };
      },
    }),
    web_search: tool({
      description: "Search the web with DuckDuckGo. Use for current facts, prices, events.",
      inputSchema: z.object({
        query: z.string().describe("The search query."),
      }),
      execute: async ({ query }) => {
        const results = await webSearch(query, 8);
        if (!results.length) return { error: "No results found." };
        return { results };
      },
    }),
    read_web_page: tool({
      description: "Read the text content of a web page.",
      inputSchema: z.object({ url: z.string().url() }),
      execute: async ({ url }) => ({ content: await fetchPageText(url) }),
    }),
    add_note: tool({
      description: "Save a note by title and optional body.",
      inputSchema: z.object({ title: z.string(), body: z.string().default("") }),
      execute: async ({ title, body }) => addNote({ title, body }),
    }),
    search_notes: tool({
      description: "Search the user's saved notes.",
      inputSchema: z.object({ query: z.string().optional() }),
      execute: async ({ query }) => searchNotes(query),
    }),
    add_todo: tool({
      description: "Add an item to the user's to-do list.",
      inputSchema: z.object({ text: z.string() }),
      execute: async ({ text }) => addTodo(text),
    }),
    complete_todo: tool({
      description: "Mark a to-do as done by its numeric id.",
      inputSchema: z.object({ id: z.number() }),
      execute: async ({ id }) => completeTodo(id),
    }),
    list_todos: tool({
      description: "List the user's open and completed todos.",
      inputSchema: z.object({}),
      execute: async () => listTodos(),
    }),
    add_event: tool({
      description: "Add a calendar event. startAt must be ISO 8601 (e.g. 2027-01-15T18:00).",
      inputSchema: z.object({
        title: z.string(),
        startAt: z.string(),
        notes: z.string().default(""),
      }),
      execute: async ({ title, startAt, notes }) => addEvent({ title, startAt, notes }),
    }),
    list_events: tool({
      description: "List upcoming and past calendar events.",
      inputSchema: z.object({}),
      execute: async () => listEvents(),
    }),
    list_recent_emails: tool({
      description: "List recent inbox emails (sender, subject, snippet).",
      inputSchema: z.object({ count: z.number().min(1).max(25).default(10) }),
      execute: async ({ count }) => {
        await requireGmail();
        return listRecentEmails(count);
      },
    }),
    read_email: tool({
      description: "Read the full text of one email by its Gmail message id.",
      inputSchema: z.object({ id: z.string() }),
      execute: async ({ id }) => {
        await requireGmail();
        return { content: await readEmail(id) };
      },
    }),
    create_email_draft: tool({
      description: "Create an email draft in the user's Gmail Drafts folder (never sends).",
      inputSchema: z.object({
        to: z.string(),
        subject: z.string(),
        body: z.string(),
      }),
      execute: async ({ to, subject, body }) => {
        await requireGmail();
        return createDraft({ to, subject, body });
      },
    }),
    make_quiz: tool({
      description:
        "Generate an interactive multiple-choice quiz the user can play in the app. Use when the user asks for a quiz or to test their knowledge.",
      inputSchema: z.object({
        topic: z.string().describe("What the quiz is about."),
        count: z.number().min(1).max(10).default(5),
        difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
      }),
      execute: async ({ topic, count, difficulty }) => {
        const { getChatModel } = await import("@/lib/ai");
        const quiz: Quiz = await generateQuiz(topic, count, difficulty, await getChatModel());
        return { quiz };
      },
    }),
  };
}

export type JarvisTools = ReturnType<typeof createJarvisTools>;

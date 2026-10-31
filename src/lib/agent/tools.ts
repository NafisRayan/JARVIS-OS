import type { ToolSchema } from "@/lib/openai";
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

const defs: ToolSchema[] = [
  {
    type: "function",
    function: {
      name: "get_news",
      description: "Fetch current news headlines from the user's RSS feed list.",
      parameters: {
        type: "object",
        properties: {
          count: { type: "number", description: "How many headlines (default 10, max 20)" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description: "Search the web with DuckDuckGo. Returns titles, URLs and short descriptions.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_web_page",
      description: "Fetch a URL and return its readable text content (first ~8000 chars).",
      parameters: {
        type: "object",
        properties: { url: { type: "string" } },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "add_note",
      description: "Save a note.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          body: { type: "string" },
        },
        required: ["title"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_notes",
      description: "Search saved notes by keyword. No query = list recent notes.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "add_todo",
      description: "Add an item to the user's todo list.",
      parameters: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "complete_todo",
      description: "Mark a todo as done by its numeric id.",
      parameters: {
        type: "object",
        properties: { id: { type: "number" } },
        required: ["id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_todos",
      description: "List the user's open and completed todos.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "add_event",
      description: "Add a calendar event. startAt must be ISO 8601 (e.g. 2026-11-02T15:00).",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          startAt: { type: "string" },
          notes: { type: "string" },
        },
        required: ["title", "startAt"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_events",
      description: "List upcoming and past calendar events.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "list_recent_emails",
      description: "List recent inbox emails (sender, subject, snippet).",
      parameters: {
        type: "object",
        properties: { count: { type: "number" } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_email",
      description: "Read the full text of one email by its Gmail message id.",
      parameters: {
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_email_draft",
      description:
        "Create an email draft in the user's Gmail Drafts folder (never sends).",
      parameters: {
        type: "object",
        properties: {
          to: { type: "string" },
          subject: { type: "string" },
          body: { type: "string" },
        },
        required: ["to", "subject", "body"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "make_quiz",
      description:
        "Generate an interactive multiple-choice quiz the user can play in the app. Use when the user asks for a quiz or to test their knowledge.",
      parameters: {
        type: "object",
        properties: {
          topic: { type: "string", description: "What the quiz is about." },
          count: { type: "number", description: "Number of questions, 1-10. Default 5." },
          difficulty: {
            type: "string",
            description: "easy, medium, or hard. Default medium.",
          },
        },
        required: ["topic"],
      },
    },
  },
];

export function getToolDefs(toolCapable: boolean): ToolSchema[] {
  return toolCapable ? defs : [];
}

export async function execTool(name: string, args: Record<string, unknown>): Promise<string> {
  try {
    switch (name) {
      case "get_news": {
        const settings = await getSettings();
        const count = clampNum(args.count, 1, 20, 10);
        const items = await fetchFeeds(settings.rssFeeds, count);
        if (!items.length) return JSON.stringify({ error: "No headlines available right now." });
        return JSON.stringify(items);
      }
      case "web_search": {
        const results = await webSearch(String(args.query ?? ""), 8);
        if (!results.length) return JSON.stringify({ error: "No results found." });
        return JSON.stringify(results);
      }
      case "read_web_page":
        return JSON.stringify({ content: await fetchPageText(String(args.url ?? "")) });
      case "add_note":
        return await addNote({
          title: String(args.title ?? "Untitled"),
          body: args.body ? String(args.body) : "",
        });
      case "search_notes":
        return await searchNotes(args.query ? String(args.query) : undefined);
      case "add_todo":
        return await addTodo(String(args.text ?? ""));
      case "complete_todo":
        return await completeTodo(Math.trunc(Number(args.id ?? -1)));
      case "list_todos":
        return await listTodos();
      case "add_event":
        return await addEvent({
          title: String(args.title ?? "Untitled event"),
          startAt: String(args.startAt ?? ""),
          notes: args.notes ? String(args.notes) : "",
        });
      case "list_events":
        return await listEvents();
      case "list_recent_emails": {
        if (!(await isConnected()))
          return JSON.stringify({ error: "Gmail is not connected. Connect it in Settings." });
        return JSON.stringify(await listRecentEmails(clampNum(args.count, 1, 25, 10)));
      }
      case "read_email": {
        if (!(await isConnected()))
          return JSON.stringify({ error: "Gmail is not connected. Connect it in Settings." });
        return JSON.stringify({ content: await readEmail(String(args.id ?? "")) });
      }
      case "create_email_draft": {
        if (!(await isConnected()))
          return JSON.stringify({ error: "Gmail is not connected. Connect it in Settings." });
        return await createDraft({
          to: String(args.to ?? ""),
          subject: String(args.subject ?? ""),
          body: String(args.body ?? ""),
        });
      }
      case "make_quiz": {
        const settings = await getSettings();
        const quiz = await generateQuiz(
          String(args.topic ?? "").slice(0, 300),
          clampNum(args.count, 1, 10, 5),
          String(args.difficulty ?? "medium").slice(0, 20),
          settings,
        );
        // Marker is intercepted by the agent loop and delivered as a
        // "quiz" widget event; the model only acknowledges it.
        return `@@QUIZ@@${JSON.stringify(quiz)}@@END@@\nQuiz delivered to the user as an interactive widget. Acknowledge briefly — do NOT list the questions yourself.`;
      }
      default:
        return JSON.stringify({ error: `unknown tool: ${name}` });
    }
  } catch (err) {
    return JSON.stringify({
      error: err instanceof Error ? err.message : `tool ${name} failed`,
    });
  }
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.trunc(n), min), max);
}

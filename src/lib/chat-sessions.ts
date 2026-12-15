import type { UIMessage } from "ai";

/** A run of messages starting at one user turn — what the history lists show. */
export type ChatSession = { title: string; messages: UIMessage[] };

/** Interactive quiz payload produced by the make_quiz tool; rendered by
 * QuizPlayer in both chat UIs. Defined here so the extraction helper and the
 * renderer share one shape. */
export type QuizData = {
  title: string;
  questions: Array<{
    question: string;
    options: string[];
    answerIndex: number;
    explanation: string;
  }>;
};

/** Pull the rendered quiz out of an assistant message: the make_quiz tool's
 * output-available part carries `{ quiz }`. Returns null while the tool is
 * running, when absent, or when the payload is malformed. */
export function quizFromMessage(m: UIMessage): QuizData | null {
  if (m.role !== "assistant") return null;
  for (const p of m.parts) {
    if (p.type !== "tool-make_quiz" || p.state !== "output-available") continue;
    const output: unknown = p.output;
    if (output !== null && typeof output === "object" && "quiz" in output) {
      const quiz = validQuiz(output.quiz);
      if (quiz) return quiz;
    }
  }
  return null;
}

/** Structural guard for the quiz payload: every field QuizPlayer reads must
 * be present and well-typed, so a malformed tool result can't crash the
 * renderer mid-render. */
function validQuiz(value: unknown): QuizData | null {
  if (value === null || typeof value !== "object") return null;
  const { title, questions } = value as Record<string, unknown>;
  if (typeof title !== "string" || !Array.isArray(questions) || questions.length === 0) return null;
  const checked: QuizData["questions"] = [];
  for (const q of questions) {
    if (q === null || typeof q !== "object") return null;
    const { question, options, answerIndex, explanation } = q as Record<string, unknown>;
    if (typeof question !== "string" || typeof explanation !== "string") return null;
    if (!Array.isArray(options) || options.length === 0 || options.some((o) => typeof o !== "string")) return null;
    if (typeof answerIndex !== "number" || !Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) return null;
    checked.push({ question, options, answerIndex, explanation });
  }
  return { title, questions: checked };
}

/** Appends messages not yet in `history` (matched by id). Shared by the /os
 * and /basic chat clients so finished exchanges land in the history lists in
 * both UIs without double-inserting across reloads. */
export function mergeHistory(history: UIMessage[], messages: UIMessage[]): UIMessage[] {
  const known = new Set(history.map((m) => m.id));
  const fresh = messages.filter((m) => !known.has(m.id));
  return fresh.length ? [...history, ...fresh] : history;
}

/** Joined text of a message's text parts (tool/file parts are skipped). */
export function firstText(m: UIMessage): string {
  return m.parts
    // inline file attachments travel as "[Attached: name] …" text parts;
    // they render as chips, never as prose / speech / titles
    .filter((p): p is { type: "text"; text: string } => p.type === "text" && !p.text.startsWith("[Attached: "))
    .map((p) => p.text)
    .join(" ");
}

/** One predicate everywhere an image attachment is detected or removed —
 * server-side stripping (non-vision models) and client-side error salvage
 * must agree on what counts as an image, or they drift apart. */
export function isImagePart(p: UIMessage["parts"][number]): boolean {
  return p.type === "file" && p.mediaType?.startsWith("image/");
}

/** Splits a flat transcript into sessions, newest first. A session starts at
 * each user message; anything before the first user message is dropped. */
export function groupSessions(all: UIMessage[]): ChatSession[] {
  const sessions: ChatSession[] = [];
  for (const m of all) {
    if (m.role === "user") sessions.push({ title: firstText(m).slice(0, 60), messages: [] });
    if (sessions.length) sessions[sessions.length - 1].messages.push(m);
  }
  return sessions.reverse();
}

/** Tool name → short uppercase chip label. */
export const TOOL_LABELS: Record<string, string> = {
  get_news: "NEWS",
  web_search: "SEARCH",
  read_web_page: "READ",
  get_weather: "WEATHER",
  add_note: "NOTE",
  search_notes: "NOTES",
  add_todo: "TODO",
  complete_todo: "TODO",
  list_todos: "TODOS",
  add_event: "EVENT",
  list_events: "SCHEDULE",
  list_recent_emails: "INBOX",
  read_email: "EMAIL",
  create_email_draft: "DRAFT",
  make_quiz: "QUIZ",
  remember: "MEMORY",
  search_memory: "MEMORY",
  list_calendar_events: "CALENDAR",
  search_calendar_events: "CALENDAR",
  create_calendar_event: "EVENT",
  list_tasks: "TASKS",
  add_task: "TASK",
  search_documents: "DOCS",
  generate_image: "IMAGE",
  generate_video: "VIDEO",
  check_video: "VIDEO",
  set_reminder: "REMINDER",
  create_schedule: "SCHEDULE",
  search_history: "HISTORY",
  run_code: "CODE",
};

export function toolLabel(toolName: string): string {
  return TOOL_LABELS[toolName] ?? "WORKING";
}

export type ToolChip = { label: string; running: boolean };

/** Visible tool-call chips for one assistant message. */
export function toolChips(m: UIMessage): ToolChip[] {
  const chips: ToolChip[] = [];
  for (const p of m.parts) {
    if (!p.type.startsWith("tool-") || !("state" in p)) continue;
    const state = String(p.state);
    const failed = state === "output-error";
    if (state !== "input-streaming" && state !== "input-available" && state !== "output-available" && !failed) continue;
    chips.push({ label: toolLabel(p.type.slice("tool-".length)), running: state !== "output-available" && !failed });
  }
  return chips;
}

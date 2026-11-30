import type { UIMessage } from "ai";

export type Msg = UIMessage;
export type Session = { title: string; messages: Msg[] };

export function firstText(m: Msg): string {
  return m.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join(" ");
}

export function groupSessions(all: Msg[]): Session[] {
  const sessions: Session[] = [];
  for (const m of all) {
    if (m.role === "user") sessions.push({ title: firstText(m).slice(0, 60), messages: [] });
    if (sessions.length) sessions[sessions.length - 1].messages.push(m);
  }
  return sessions.reverse();
}

/** Tool-name → chrome label, phantom style (mono uppercase tags). */
export const STATUS_LABELS: Record<string, string> = {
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

export function statusLabel(toolName: string): string {
  return STATUS_LABELS[toolName] ?? "WORKING";
}

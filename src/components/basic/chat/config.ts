import type { AgentMode } from "@/lib/jarvis-agent";
import { Bell, CircleHelp, Database, Image, Lightbulb, Newspaper, type LucideIcon } from "lucide-react";

/** Live activity labels per tool (streamed tool parts → progress rows). */
export const STATUS_LABELS: Record<string, string> = {
  get_news: "Fetching news",
  web_search: "Searching",
  read_web_page: "Reading",
  make_quiz: "Creating your quiz",
  add_note: "Saving note",
  search_notes: "Searching notes",
  add_todo: "Adding to-do",
  complete_todo: "Updating to-do",
  list_todos: "Checking to-dos",
  add_event: "Adding event",
  list_events: "Checking schedule",
  list_recent_emails: "Checking email",
  read_email: "Reading email",
  create_email_draft: "Drafting email",
  get_weather: "Checking weather",
  search_documents: "Searching your documents",
  list_calendar_events: "Checking calendar",
  search_calendar_events: "Searching calendar",
  create_calendar_event: "Creating event",
  list_tasks: "Checking tasks",
  add_task: "Adding task",
  remember: "Saving to memory",
  search_memory: "Recalling memories",
  set_reminder: "Setting reminder",
  create_schedule: "Creating schedule",
  generate_image: "Generating image",
  generate_video: "Generating video (this can take a few minutes)",
  check_video: "Checking video generation",
  search_history: "Searching conversations",
  run_code: "Running code",
};

/* Home tool cards: the six most-used entry points. The full catalog lives in
 * the /os tools grid; everything here is also reachable by just asking. */
export type HomeTool = { icon: LucideIcon; title: string; subtitle: string } & (
  | { kind: "prefill"; prefill: string }
  | { kind: "mode"; mode: AgentMode }
  | { kind: "prompt"; prompt: string }
);

export const TOOLS: readonly HomeTool[] = [
  {
    kind: "prefill",
    icon: Image,
    title: "Image studio",
    subtitle: "pictures from a description",
    prefill: "Generate an image of ",
  },
  {
    kind: "mode",
    icon: Lightbulb,
    title: "Deep Research",
    subtitle: "multi-hop, cited answers",
    mode: "research",
  },
  {
    kind: "prompt",
    icon: Newspaper,
    title: "News briefing",
    subtitle: "headlines from your feeds",
    prompt: "Give me the latest news headlines",
  },
  {
    kind: "prefill",
    icon: Bell,
    title: "Reminders",
    subtitle: "with push notifications",
    prefill: "Remind me to ",
  },
  {
    kind: "prompt",
    icon: Database,
    title: "Memory",
    subtitle: "remembers across sessions",
    prompt: "What do you remember about me?",
  },
  {
    kind: "prefill",
    icon: CircleHelp,
    title: "Quiz me",
    subtitle: "playable, any topic",
    prefill: "Make me a quiz about ",
  },
];

/* Agent modes: everyday chat vs. multi-hop web research with cited sources. */
export const MODES: ReadonlyArray<{ value: AgentMode; label: string; title: string }> = [
  { value: "chat", label: "Chat", title: "Everyday conversation" },
  { value: "research", label: "Deep Research", title: "Multi-hop web research with cited sources" },
];

export function timeGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

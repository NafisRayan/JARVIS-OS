import type { AgentMode } from "@/lib/jarvis-agent";
import { Icon } from "./icons";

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
export const TOOLS: ReadonlyArray<
  | { kind: "prefill"; icon: typeof Icon.Image; title: string; subtitle: string; prefill: string }
  | { kind: "mode"; icon: typeof Icon.Idea; title: string; subtitle: string; mode: AgentMode }
  | { kind: "prompt"; icon: typeof Icon.News; title: string; subtitle: string; prompt: string }
> = [
  {
    kind: "prefill",
    icon: Icon.Image,
    title: "Image studio",
    subtitle: "pictures from a description",
    prefill: "Generate an image of ",
  },
  {
    kind: "mode",
    icon: Icon.Idea,
    title: "Deep Research",
    subtitle: "multi-hop, cited answers",
    mode: "research",
  },
  {
    kind: "prompt",
    icon: Icon.News,
    title: "News briefing",
    subtitle: "headlines from your feeds",
    prompt: "Give me the latest news headlines",
  },
  {
    kind: "prefill",
    icon: Icon.Refresh,
    title: "Reminders",
    subtitle: "with push notifications",
    prefill: "Remind me to ",
  },
  {
    kind: "prompt",
    icon: Icon.Database,
    title: "Memory",
    subtitle: "remembers across sessions",
    prompt: "What do you remember about me?",
  },
  {
    kind: "prefill",
    icon: Icon.Quiz,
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

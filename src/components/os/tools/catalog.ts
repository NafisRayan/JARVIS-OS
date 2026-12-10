/** Every JARVIS capability shown in the /os Tools grid and list.
 * `seed` is the prompt pre-filled in the chat composer when a tool is picked;
 * `image` is an Unsplash photo id used as the tile artwork. */
export type Tool = {
  cat: string;
  title: string;
  tags: string[];
  seed: string;
  image: string;
};

export const TOOLS: readonly Tool[] = [
  { cat: "RESEARCH", title: "NEWS HEADLINES", tags: ["RSS", "LIVE"], seed: "Give me the latest news headlines.", image: "photo-1504711434969-e33886168f5c" },
  { cat: "RESEARCH", title: "WEB SEARCH", tags: ["DDG", "SOURCES"], seed: "Search the web for ", image: "photo-1553484771-371a605b060b" },
  { cat: "RESEARCH", title: "DEEP RESEARCH", tags: ["MULTI-HOP", "CITED"], seed: "Do deep research on ", image: "photo-1481627834876-b7833e8f5570" },
  { cat: "RESEARCH", title: "READ ANY PAGE", tags: ["URL", "TEXT"], seed: "Read this page and summarize it: ", image: "photo-1544716278-ca5e3f4abd8c" },
  { cat: "GENERATE", title: "IMAGE GENERATION", tags: ["SEEDED", "MODEL"], seed: "Generate an image of ", image: "photo-1541701494587-cb58502866ab" },
  { cat: "GENERATE", title: "VIDEO GENERATION", tags: ["SHORT CLIP"], seed: "Generate a short video of ", image: "photo-1492691527719-9d1e07e534b4" },
  { cat: "GENERATE", title: "QUIZ ME", tags: ["PLAYABLE"], seed: "Make me a quiz about ", image: "photo-1517048676732-d65bc937f952" },
  { cat: "KNOWLEDGE", title: "LONG-TERM MEMORY", tags: ["SEMANTIC"], seed: "What do you remember about me?", image: "photo-1543286386-713bdd548da4" },
  { cat: "KNOWLEDGE", title: "DOCUMENTS RAG", tags: ["EMBEDDINGS"], seed: "Search my documents for ", image: "photo-1455390582262-044cdead277a" },
  { cat: "KNOWLEDGE", title: "SKILLS", tags: ["INSTALLABLE"], seed: "List your installed skills.", image: "photo-1522202176988-66273c2fd55f" },
  { cat: "LIFE", title: "TODOS & NOTES", tags: ["PERSISTENT"], seed: "What's on my todo list?", image: "photo-1499750310107-5fef28a66643" },
  { cat: "LIFE", title: "REMINDERS", tags: ["PUSH"], seed: "Remind me to ", image: "photo-1454165804606-c3d57bc86b40" },
  { cat: "LIFE", title: "SCHEDULED AGENTS", tags: ["CRON"], seed: "Schedule a daily digest at 9am.", image: "photo-1519389950473-47ba0277781c" },
  { cat: "LIFE", title: "AUTOMATIONS", tags: ["WHEN/THEN"], seed: "Create an automation that ", image: "photo-1550745165-9bc0b252726f" },
  { cat: "CONNECT", title: "GMAIL", tags: ["READ", "DRAFT"], seed: "Check my recent email.", image: "photo-1563986768609-322da13575f3" },
  { cat: "CONNECT", title: "CALENDAR", tags: ["READ", "CREATE"], seed: "What's on my calendar?", image: "photo-1434626881859-194d67b2b86f" },
  { cat: "CONNECT", title: "TASKS", tags: ["LIST", "ADD"], seed: "What tasks do I have?", image: "photo-1531482615713-2afd69097998" },
  { cat: "SYSTEM", title: "WEATHER", tags: ["OPEN-METEO"], seed: "What's the weather?", image: "photo-1506905925346-21bda4d32df4" },
  { cat: "SYSTEM", title: "RUN CODE", tags: ["OPT-IN"], seed: "Run some code to ", image: "photo-1555949963-aa79dcee981c" },
  { cat: "SYSTEM", title: "BACKUP & USAGE", tags: ["JSON", "30-DAY"], seed: "Show my usage for the last 30 days.", image: "photo-1451188502541-13943edb6acb" },
];

export function toolImageUrl(tool: Tool): string {
  return `https://images.unsplash.com/${tool.image}?w=800&h=800&fit=crop&q=80`;
}

export function toolSeed(title: string): string {
  return TOOLS.find((t) => t.title === title)?.seed ?? "";
}

/** Case-insensitive match on title, category or any tag. */
export function filterTools(query: string, tools: readonly Tool[] = TOOLS): Tool[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...tools];
  return tools.filter(
    (t) =>
      t.title.toLowerCase().includes(q) ||
      t.cat.toLowerCase().includes(q) ||
      t.tags.some((tag) => tag.toLowerCase().includes(q)),
  );
}

/** Groups tools by category, preserving catalog order. */
export function groupByCategory(tools: readonly Tool[]): Array<[string, Tool[]]> {
  const byCat = new Map<string, Tool[]>();
  for (const t of tools) {
    const list = byCat.get(t.cat) ?? [];
    list.push(t);
    byCat.set(t.cat, list);
  }
  return [...byCat.entries()];
}

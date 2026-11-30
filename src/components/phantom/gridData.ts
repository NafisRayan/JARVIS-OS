/* Tool tiles rendered as canvas textures — phantom.land tile composition
 * (category top-left · name top-right · tags bottom-left · LIVE bottom-right)
 * fed into the verbatim WebGL InfiniteGrid engine. One tile per JARVIS tool. */

export type GridCard = {
  title: string;
  badge: string;
  image: string;
  description: string;
  tags: string[];
  date: string;
};

type Tool = { cat: string; title: string; tags: string[]; seed: string };

/** Every JARVIS feature, one tile each. seed = prompt pre-filled when clicked. */
const TOOLS: Tool[] = [
  { cat: "RESEARCH", title: "NEWS HEADLINES", tags: ["RSS", "LIVE"], seed: "Give me the latest news headlines." },
  { cat: "RESEARCH", title: "WEB SEARCH", tags: ["DDG", "SOURCES"], seed: "Search the web for " },
  { cat: "RESEARCH", title: "DEEP RESEARCH", tags: ["MULTI-HOP", "CITED"], seed: "Do deep research on " },
  { cat: "RESEARCH", title: "READ ANY PAGE", tags: ["URL", "TEXT"], seed: "Read this page and summarize it: " },
  { cat: "GENERATE", title: "IMAGE GENERATION", tags: ["SEEDED", "MODEL"], seed: "Generate an image of " },
  { cat: "GENERATE", title: "VIDEO GENERATION", tags: ["SHORT CLIP"], seed: "Generate a short video of " },
  { cat: "GENERATE", title: "QUIZ ME", tags: ["PLAYABLE"], seed: "Make me a quiz about " },
  { cat: "KNOWLEDGE", title: "LONG-TERM MEMORY", tags: ["SEMANTIC"], seed: "What do you remember about me?" },
  { cat: "KNOWLEDGE", title: "DOCUMENTS RAG", tags: ["EMBEDDINGS"], seed: "Search my documents for " },
  { cat: "KNOWLEDGE", title: "SKILLS", tags: ["INSTALLABLE"], seed: "List your installed skills." },
  { cat: "LIFE", title: "TODOS & NOTES", tags: ["PERSISTENT"], seed: "What's on my todo list?" },
  { cat: "LIFE", title: "REMINDERS", tags: ["PUSH"], seed: "Remind me to " },
  { cat: "LIFE", title: "SCHEDULED AGENTS", tags: ["CRON"], seed: "Schedule a daily digest at 9am." },
  { cat: "LIFE", title: "AUTOMATIONS", tags: ["WHEN/THEN"], seed: "Create an automation that " },
  { cat: "CONNECT", title: "GMAIL", tags: ["READ", "DRAFT"], seed: "Check my recent email." },
  { cat: "CONNECT", title: "CALENDAR", tags: ["READ", "CREATE"], seed: "What's on my calendar?" },
  { cat: "CONNECT", title: "TASKS", tags: ["LIST", "ADD"], seed: "What tasks do I have?" },
  { cat: "SYSTEM", title: "WEATHER", tags: ["OPEN-METEO"], seed: "What's the weather?" },
  { cat: "SYSTEM", title: "RUN CODE", tags: ["OPT-IN"], seed: "Run some code to " },
  { cat: "SYSTEM", title: "BACKUP & USAGE", tags: ["JSON", "30-DAY"], seed: "Show my usage for the last 30 days." },
];

const BG = ["#101010", "#131313", "#0e0e0e", "#151515", "#111111"];

/** Draw one tool tile exactly in the phantom.tile composition (512² POT). */
export function renderToolTile(tool: Tool, idx: number): string {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const x = c.getContext("2d")!;

  x.fillStyle = BG[idx % BG.length];
  x.fillRect(0, 0, S, S);

  // hairline inner border
  x.strokeStyle = "rgba(255,255,255,.16)";
  x.lineWidth = 2;
  x.strokeRect(14, 14, S - 28, S - 28);

  // giant category watermark
  x.fillStyle = "rgba(255,255,255,.05)";
  x.font = "700 64px 'IBM Plex Mono', monospace";
  x.textBaseline = "middle";
  x.fillText(tool.cat, 30, S / 2 + 10);

  // client slot (top-left): category
  x.fillStyle = "#d7d7d7";
  x.font = "600 20px 'IBM Plex Mono', monospace";
  x.textBaseline = "top";
  x.fillText(tool.cat, 34, 36);

  // title (top-right, wraps up to 2 lines)
  x.font = "600 26px -apple-system, 'Helvetica Neue', Arial, sans-serif";
  x.fillStyle = "#ffffff";
  const words = tool.title.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (x.measureText(test).width > S - 120 && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
    if (lines.length === 2) break;
  }
  if (line && lines.length < 2) lines.push(line);
  lines.forEach((l, i) => {
    const w = x.measureText(l).width;
    x.fillText(l, S - 34 - w, 36 + i * 30);
  });

  // tags (bottom-left): mono pills
  x.font = "500 15px 'IBM Plex Mono', monospace";
  let tx = 34;
  const ty = S - 58;
  for (const tag of tool.tags) {
    const tw = x.measureText(tag).width;
    x.strokeStyle = "rgba(255,255,255,.5)";
    x.lineWidth = 1.5;
    x.beginPath();
    x.roundRect(tx, ty, tw + 22, 30, 15);
    x.stroke();
    x.fillStyle = "#e8e8e8";
    x.fillText(tag, tx + 11, ty + 8);
    tx += tw + 34;
  }

  // bottom-right: LIVE
  x.fillStyle = "#9a9a9a";
  x.textAlign = "right";
  x.fillText("LIVE", S - 34, S - 52);
  x.textAlign = "left";

  return c.toDataURL("image/png");
}

/** Tools → InfiniteGrid card data (exact engine contract). */
export function toolCardData(): GridCard[] {
  return TOOLS.map((t, i) => ({
    title: t.title,
    badge: t.cat,
    image: renderToolTile(t, i),
    description: t.seed,
    tags: t.tags,
    date: "LIVE",
  }));
}

export function toolSeed(title: string): string {
  return TOOLS.find((t) => t.title === title)?.seed ?? "";
}

/* mirrors app.js computeGridOptions — viewport-adaptive composition */
export function computeGridOptions() {
  const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
  const portrait = aspect < 1;
  return {
    gridCols: portrait ? 3 : 6,
    gridRows: portrait ? 5 : 4,
    tileSize: 2,
    baseCameraZ: 11 * Math.min(2.1, Math.max(1, 1.78 / aspect)),
    driftSpeed: 0.34,
    fov: 45,
    postProcessParams: { distortionIntensity: -0.22, vignetteDarkness: 0.42 },
  };
}

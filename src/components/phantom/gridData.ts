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

type Tool = { cat: string; title: string; tags: string[]; seed: string; icon: keyof typeof ICONS };

/* Minimal line icons, drawn on the tile canvas in phantom hairline style. */
const ICONS = {
  news: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.strokeRect(cx - 34, cy - 26, 68, 52);
    x.beginPath();
    x.moveTo(cx - 22, cy - 12); x.lineTo(cx + 22, cy - 12);
    x.moveTo(cx - 22, cy); x.lineTo(cx + 22, cy);
    x.moveTo(cx - 22, cy + 12); x.lineTo(cx + 8, cy + 12);
    x.stroke();
  },
  search: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.beginPath();
    x.arc(cx - 6, cy - 6, 22, 0, Math.PI * 2);
    x.moveTo(cx + 11, cy + 11);
    x.lineTo(cx + 30, cy + 30);
    x.stroke();
  },
  research: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.beginPath();
    x.moveTo(cx - 26, cy + 26); x.lineTo(cx - 26, cy - 26); x.lineTo(cx + 12, cy - 26); x.lineTo(cx + 26, cy - 12); x.lineTo(cx + 26, cy + 26); x.closePath();
    x.moveTo(cx + 12, cy - 26); x.lineTo(cx + 12, cy - 12); x.lineTo(cx + 26, cy - 12);
    x.moveTo(cx - 14, cy - 4); x.lineTo(cx + 14, cy - 4);
    x.moveTo(cx - 14, cy + 8); x.lineTo(cx + 14, cy + 8);
    x.moveTo(cx - 14, cy + 18); x.lineTo(cx + 6, cy + 18);
    x.stroke();
  },
  image: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.strokeRect(cx - 34, cy - 24, 68, 48);
    x.beginPath();
    x.moveTo(cx - 34, cy + 12); x.lineTo(cx - 12, cy - 8); x.lineTo(cx + 2, cy + 6); x.lineTo(cx + 14, cy - 4); x.lineTo(cx + 34, cy + 14);
    x.stroke();
    x.beginPath();
    x.arc(cx + 14, cy - 12, 6, 0, Math.PI * 2);
    x.stroke();
  },
  video: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.strokeRect(cx - 32, cy - 20, 44, 40);
    x.beginPath();
    x.moveTo(cx + 16, cy - 8); x.lineTo(cx + 32, cy - 18); x.lineTo(cx + 32, cy + 18); x.lineTo(cx + 16, cy + 8);
    x.closePath();
    x.stroke();
  },
  quiz: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.font = "600 56px 'IBM Plex Mono', monospace";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.strokeText("?", cx, cy + 2);
    x.fillText("?", cx, cy + 2);
    x.textAlign = "left";
  },
  memory: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.beginPath();
    x.arc(cx, cy, 26, 0, Math.PI * 2);
    x.stroke();
    x.beginPath();
    x.arc(cx - 8, cy - 6, 4, 0, Math.PI * 2);
    x.arc(cx + 10, cy - 2, 4, 0, Math.PI * 2);
    x.arc(cx - 2, cy + 12, 4, 0, Math.PI * 2);
    x.fillStyle = "rgba(255,255,255,.55)";
    x.fill();
  },
  docs: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.strokeRect(cx - 24, cy - 30, 40, 60);
    x.beginPath();
    x.moveTo(cx + 16, cy - 30); x.lineTo(cx + 32, cy - 14); x.lineTo(cx + 32, cy + 30); x.lineTo(cx + 16, cy + 30);
    x.moveTo(cx - 14, cy - 16); x.lineTo(cx + 6, cy - 16);
    x.moveTo(cx - 14, cy - 4); x.lineTo(cx + 6, cy - 4);
    x.moveTo(cx - 14, cy + 8); x.lineTo(cx + 6, cy + 8);
    x.stroke();
  },
  skills: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.beginPath();
    x.arc(cx, cy, 10, 0, Math.PI * 2);
    x.stroke();
    for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3, Math.PI, (4 * Math.PI) / 3, (5 * Math.PI) / 3]) {
      x.beginPath();
      x.moveTo(cx + Math.cos(a) * 16, cy + Math.sin(a) * 16);
      x.lineTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30);
      x.stroke();
    }
  },
  todo: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.strokeRect(cx - 28, cy - 30, 56, 60);
    x.beginPath();
    x.moveTo(cx - 16, cy - 14); x.lineTo(cx - 10, cy - 8); x.lineTo(cx + 2, cy - 20);
    x.moveTo(cx - 16, cy + 4); x.lineTo(cx - 10, cy + 10); x.lineTo(cx + 2, cy - 2);
    x.moveTo(cx + 8, cy - 14); x.lineTo(cx + 18, cy - 14);
    x.moveTo(cx + 8, cy + 4); x.lineTo(cx + 18, cy + 4);
    x.moveTo(cx - 16, cy + 20); x.lineTo(cx + 18, cy + 20);
    x.stroke();
  },
  bell: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.beginPath();
    x.arc(cx, cy - 4, 18, Math.PI, 0);
    x.lineTo(cx + 24, cy + 14);
    x.lineTo(cx - 24, cy + 14);
    x.closePath();
    x.stroke();
    x.beginPath();
    x.arc(cx, cy + 22, 5, 0, Math.PI * 2);
    x.stroke();
  },
  cron: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.strokeRect(cx - 28, cy - 26, 56, 52);
    x.beginPath();
    x.moveTo(cx - 28, cy - 12); x.lineTo(cx + 28, cy - 12);
    x.moveTo(cx - 12, cy - 26); x.lineTo(cx - 12, cy - 34);
    x.moveTo(cx + 12, cy - 26); x.lineTo(cx + 12, cy - 34);
    x.moveTo(cx, cy); x.lineTo(cx + 8, cy + 10);
    x.stroke();
  },
  bolt: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.beginPath();
    x.moveTo(cx + 6, cy - 30); x.lineTo(cx - 16, cy + 4); x.lineTo(cx - 2, cy + 4); x.lineTo(cx - 8, cy + 30); x.lineTo(cx + 16, cy - 6); x.lineTo(cx + 2, cy - 6);
    x.closePath();
    x.stroke();
  },
  mail: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.strokeRect(cx - 34, cy - 22, 68, 44);
    x.beginPath();
    x.moveTo(cx - 34, cy - 22); x.lineTo(cx, cy + 4); x.lineTo(cx + 34, cy - 22);
    x.stroke();
  },
  calendar: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.strokeRect(cx - 30, cy - 24, 60, 50);
    x.beginPath();
    x.moveTo(cx - 30, cy - 10); x.lineTo(cx + 30, cy - 10);
    x.moveTo(cx - 14, cy - 24); x.lineTo(cx - 14, cy - 34);
    x.moveTo(cx + 14, cy - 24); x.lineTo(cx + 14, cy - 34);
    x.stroke();
    x.fillRect(cx - 18, cy, 10, 10);
  },
  tasks: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    for (const dy of [-18, 0, 18]) {
      x.strokeRect(cx - 30, cy + dy - 7, 14, 14);
    }
    x.beginPath();
    x.moveTo(cx - 27, cy - 18); x.lineTo(cx - 23, cy - 14); x.lineTo(cx - 17, cy - 22);
    x.moveTo(cx - 27, cy); x.lineTo(cx - 23, cy + 4); x.lineTo(cx - 17, cy - 4);
    x.moveTo(cx - 6, cy - 11); x.lineTo(cx + 30, cy - 11);
    x.moveTo(cx - 6, cy + 7); x.lineTo(cx + 30, cy + 7);
    x.moveTo(cx - 6, cy + 25); x.lineTo(cx + 30, cy + 25);
    x.stroke();
  },
  weather: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.beginPath();
    x.arc(cx - 12, cy + 4, 16, 0, Math.PI * 2);
    x.stroke();
    x.beginPath();
    x.arc(cx + 6, cy - 4, 20, Math.PI * 0.6, Math.PI * 1.9);
    x.stroke();
    for (const dx of [-16, -2, 12]) {
      x.beginPath();
      x.moveTo(cx + dx, cy + 22); x.lineTo(cx + dx - 4, cy + 30);
      x.stroke();
    }
  },
  code: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.beginPath();
    x.moveTo(cx - 14, cy - 18); x.lineTo(cx - 30, cy); x.lineTo(cx - 14, cy + 18);
    x.moveTo(cx + 14, cy - 18); x.lineTo(cx + 30, cy); x.lineTo(cx + 14, cy + 18);
    x.moveTo(cx - 4, cy + 24); x.lineTo(cx + 4, cy - 24);
    x.stroke();
  },
  backup: (x: CanvasRenderingContext2D, cx: number, cy: number) => {
    x.beginPath();
    x.arc(cx, cy - 6, 24, Math.PI * 0.9, Math.PI * 0.4);
    x.moveTo(cx - 20, cy + 2);
    x.stroke();
    x.beginPath();
    x.moveTo(cx, cy - 26); x.lineTo(cx - 10, cy - 14); x.moveTo(cx, cy - 26); x.lineTo(cx + 10, cy - 14);
    x.moveTo(cx, cy - 26); x.lineTo(cx, cy + 8);
    x.stroke();
    x.strokeRect(cx - 26, cy + 16, 52, 12);
  },
} as const;

/** Every JARVIS feature, one tile each. seed = prompt pre-filled when clicked. */
const TOOLS: Tool[] = [
  { cat: "RESEARCH", title: "NEWS HEADLINES", tags: ["RSS", "LIVE"], seed: "Give me the latest news headlines.", icon: "news" },
  { cat: "RESEARCH", title: "WEB SEARCH", tags: ["DDG", "SOURCES"], seed: "Search the web for ", icon: "search" },
  { cat: "RESEARCH", title: "DEEP RESEARCH", tags: ["MULTI-HOP", "CITED"], seed: "Do deep research on ", icon: "research" },
  { cat: "RESEARCH", title: "READ ANY PAGE", tags: ["URL", "TEXT"], seed: "Read this page and summarize it: ", icon: "docs" },
  { cat: "GENERATE", title: "IMAGE GENERATION", tags: ["SEEDED", "MODEL"], seed: "Generate an image of ", icon: "image" },
  { cat: "GENERATE", title: "VIDEO GENERATION", tags: ["SHORT CLIP"], seed: "Generate a short video of ", icon: "video" },
  { cat: "GENERATE", title: "QUIZ ME", tags: ["PLAYABLE"], seed: "Make me a quiz about ", icon: "quiz" },
  { cat: "KNOWLEDGE", title: "LONG-TERM MEMORY", tags: ["SEMANTIC"], seed: "What do you remember about me?", icon: "memory" },
  { cat: "KNOWLEDGE", title: "DOCUMENTS RAG", tags: ["EMBEDDINGS"], seed: "Search my documents for ", icon: "docs" },
  { cat: "KNOWLEDGE", title: "SKILLS", tags: ["INSTALLABLE"], seed: "List your installed skills.", icon: "skills" },
  { cat: "LIFE", title: "TODOS & NOTES", tags: ["PERSISTENT"], seed: "What's on my todo list?", icon: "todo" },
  { cat: "LIFE", title: "REMINDERS", tags: ["PUSH"], seed: "Remind me to ", icon: "bell" },
  { cat: "LIFE", title: "SCHEDULED AGENTS", tags: ["CRON"], seed: "Schedule a daily digest at 9am.", icon: "cron" },
  { cat: "LIFE", title: "AUTOMATIONS", tags: ["WHEN/THEN"], seed: "Create an automation that ", icon: "bolt" },
  { cat: "CONNECT", title: "GMAIL", tags: ["READ", "DRAFT"], seed: "Check my recent email.", icon: "mail" },
  { cat: "CONNECT", title: "CALENDAR", tags: ["READ", "CREATE"], seed: "What's on my calendar?", icon: "calendar" },
  { cat: "CONNECT", title: "TASKS", tags: ["LIST", "ADD"], seed: "What tasks do I have?", icon: "tasks" },
  { cat: "SYSTEM", title: "WEATHER", tags: ["OPEN-METEO"], seed: "What's the weather?", icon: "weather" },
  { cat: "SYSTEM", title: "RUN CODE", tags: ["OPT-IN"], seed: "Run some code to ", icon: "code" },
  { cat: "SYSTEM", title: "BACKUP & USAGE", tags: ["JSON", "30-DAY"], seed: "Show my usage for the last 30 days.", icon: "backup" },
];

/* image per tool — high-quality Unsplash photography (hotlinked CDN, no key) */
const TOOL_IMAGES: Record<string, string> = {
  "NEWS HEADLINES": "photo-1504711434969-e33886168f5c",
  "WEB SEARCH": "photo-1553484771-371a605b060b",
  "DEEP RESEARCH": "photo-1481627834876-b7833e8f5570",
  "READ ANY PAGE": "photo-1544716278-ca5e3f4abd8c",
  "IMAGE GENERATION": "photo-1541701494587-cb58502866ab",
  "VIDEO GENERATION": "photo-1492691527719-9d1e07e534b4",
  "QUIZ ME": "photo-1517048676732-d65bc937f952",
  "LONG-TERM MEMORY": "photo-1543286386-713bdd548da4",
  "DOCUMENTS RAG": "photo-1455390582262-044cdead277a",
  SKILLS: "photo-1522202176988-66273c2fd55f",
  "TODOS & NOTES": "photo-1499750310107-5fef28a66643",
  REMINDERS: "photo-1454165804606-c3d57bc86b40",
  "SCHEDULED AGENTS": "photo-1519389950473-47ba0277781c",
  AUTOMATIONS: "photo-1550745165-9bc0b252726f",
  GMAIL: "photo-1563986768609-322da13575f3",
  CALENDAR: "photo-1434626881859-194d67b2b86f",
  TASKS: "photo-1531482615713-2afd69097998",
  WEATHER: "photo-1506905925346-21bda4d32df4",
  "RUN CODE": "photo-1555949963-aa79dcee981c",
  "BACKUP & USAGE": "photo-1451188502541-13943edb6acb",
};

function toolImageUrl(title: string): string {
  const id = TOOL_IMAGES[title] ?? "photo-1541701494587-cb58502866ab";
  return `https://images.unsplash.com/${id}?w=800&h=800&fit=crop&q=80`;
}

function loadImage(src: string, timeoutMs = 8000): Promise<HTMLImageElement> {
  const { promise, resolve, reject } = Promise.withResolvers<HTMLImageElement>();
  const timer = setTimeout(() => reject(new Error("image timeout")), timeoutMs);
  const img = new Image();
  img.crossOrigin = "anonymous"; // Unsplash CDN allows it — keeps the canvas untainted
  img.onload = () => {
    clearTimeout(timer);
    resolve(img);
  };
  img.onerror = () => {
    clearTimeout(timer);
    reject(new Error("image failed"));
  };
  img.src = src;
  return promise;
}

/** Bake one tool tile: real image + phantom text overlay (client top-left,
 * title bottom-left, tags + LIVE bottom) — the real site draws text ON the art. */
async function renderToolTile(tool: Tool, idx: number): Promise<string> {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const x = c.getContext("2d")!;

  const img = await loadImage(toolImageUrl(tool.title)).catch(() => null);
  if (img) {
    // cover-crop into the square
    const s = Math.max(S / img.naturalWidth, S / img.naturalHeight);
    const dw = img.naturalWidth * s;
    const dh = img.naturalHeight * s;
    x.drawImage(img, (S - dw) / 2, (S - dh) / 2, dw, dh);
  } else {
    x.fillStyle = "#131313";
    x.fillRect(0, 0, S, S);
  }

  // light scrims top + bottom so overlay text pops (much lighter than before)
  const fadeTop = x.createLinearGradient(0, 0, 0, S * 0.26);
  fadeTop.addColorStop(0, "rgba(3,3,3,.4)");
  fadeTop.addColorStop(1, "rgba(3,3,3,0)");
  x.fillStyle = fadeTop;
  x.fillRect(0, 0, S, S * 0.26);
  const fade = x.createLinearGradient(0, S * 0.62, 0, S);
  fade.addColorStop(0, "rgba(3,3,3,0)");
  fade.addColorStop(1, "rgba(3,3,3,.7)");
  x.fillStyle = fade;
  x.fillRect(0, S * 0.62, S, S * 0.38);

  // client slot (top-left): category
  x.fillStyle = "rgba(255,255,255,.92)";
  x.font = "600 20px 'IBM Plex Mono', monospace";
  x.textBaseline = "top";
  x.fillText(tool.cat, 30, 26);

  // title (bottom-left, up to 2 lines, tight tracking like the real tiles)
  x.fillStyle = "#ffffff";
  x.font = "600 34px -apple-system, 'Helvetica Neue', Arial, sans-serif";
  const words = tool.title.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (x.measureText(test).width > S - 70 && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  const titleY = S - 150 - (lines.length - 1) * 38;
  lines.forEach((l, i) => x.fillText(l, 30, titleY + i * 38));

  // tags (bottom-left): dark pills — like the real tiles
  x.font = "500 15px 'IBM Plex Mono', monospace";
  let tx = 30;
  const ty = S - 62;
  for (const tag of tool.tags) {
    const tw = x.measureText(tag).width;
    x.fillStyle = "rgba(24,24,24,.85)";
    x.beginPath();
    x.roundRect(tx, ty, tw + 24, 32, 16);
    x.fill();
    x.fillStyle = "#ffffff";
    x.fillText(tag, tx + 12, ty + 9);
    tx += tw + 36;
  }

  // bottom-right: LIVE
  x.fillStyle = "rgba(255,255,255,.75)";
  x.textAlign = "right";
  x.fillText("LIVE", S - 30, S - 50);
  x.textAlign = "left";

  return c.toDataURL("image/jpeg", 0.92);
}

/** Tools → InfiniteGrid card data (async: bakes image tiles).
 * One failing image must never blank the whole grid — per-tool fallback. */
export async function toolCardData(): Promise<GridCard[]> {
  return Promise.all(
    TOOLS.map(async (t, i) => {
      let image: string;
      try {
        image = await renderToolTile(t, i);
      } catch {
        image = fallbackTile(t, i);
      }
      return {
        title: t.title,
        badge: t.cat,
        image,
        description: t.seed,
        tags: t.tags,
        date: "LIVE",
      };
    }),
  );
}

/** Canvas-only poster (no remote image) — never taints or throws. */
function fallbackTile(t: { cat: string; title: string }, idx: number): string {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const x = c.getContext("2d")!;
  const grad = x.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, "#0e7490");
  grad.addColorStop(1, "#312e81");
  x.fillStyle = grad;
  x.fillRect(0, 0, S, S);
  x.fillStyle = "#ffffff";
  x.font = "700 40px 'IBM Plex Mono', monospace";
  x.textAlign = "center";
  x.fillText(t.title.toUpperCase().slice(0, 24), S / 2, S / 2);
  x.font = "500 15px 'IBM Plex Mono', monospace";
  x.fillText("LIVE — JARVIS", S / 2, S / 2 + 40);
  return c.toDataURL("image/png");
}

export function toolSeed(title: string): string {
  return TOOLS.find((t) => t.title === title)?.seed ?? "";
}

/** Tools → rows for the list overlay (All-projects style). */
export type ToolRow = { cat: string; title: string; tags: string[]; seed: string };
export function toolList(): ToolRow[] {
  return TOOLS.map((t) => ({ cat: t.cat, title: t.title, tags: t.tags, seed: t.seed }));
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
    driftSpeed: 0, // no auto-drift: the grid moves only when dragged
    bobX: 0, bobY: 0,
    fov: 45,
    postProcessParams: { distortionIntensity: -0.22, vignetteDarkness: 0.15 },
  };
}

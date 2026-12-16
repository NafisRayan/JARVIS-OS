/* Tool router (OGAM toolEmbeddingRouter): trims the tool list for
 * small-context models by ranking tool descriptions against the request. */

export const ALWAYS_TOOLS = ["remember", "search_memory", "web_search", "get_current_datetime"];
export const SMALL_CONTEXT = 8192;
export const SMALL_BUDGET = 12;

export function toolBudget(contextWindow: number, total: number): number {
  return contextWindow <= SMALL_CONTEXT ? SMALL_BUDGET : total;
}

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[_-]/g, " ")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2),
  );

export function keywordScore(query: string, name: string, description: string): number {
  const q = words(query);
  const d = words(`${name} ${name} ${description}`);
  let s = 0;
  for (const w of q) {
    if (d.has(w)) s += 1;
    else for (const x of d) if (x.startsWith(w) || w.startsWith(x)) { s += 0.5; break; }
  }
  return s;
}

export type ToolDesc = { name: string; description: string };
export type Embedder = (texts: string[]) => Promise<number[][]>;

const embedCache = new Map<string, number[]>();

export async function selectTools(
  userText: string,
  tools: ToolDesc[],
  budget: number,
  embed?: Embedder,
): Promise<string[]> {
  if (budget >= tools.length) return tools.map((t) => t.name);
  const always = tools.filter((t) => ALWAYS_TOOLS.includes(t.name)).map((t) => t.name);
  const rest = tools.filter((t) => !ALWAYS_TOOLS.includes(t.name));
  let scored: Array<{ name: string; score: number }>;
  try {
    if (!embed) throw new Error("no embedder");
    const missing = rest.filter((t) => !embedCache.has(t.name));
    if (missing.length) {
      const vecs = await embed(missing.map((t) => `${t.name}: ${t.description}`));
      missing.forEach((t, i) => embedCache.set(t.name, vecs[i]));
    }
    const [q] = await embed([userText]);
    scored = rest.map((t) => ({
      name: t.name,
      score: cosine(q, embedCache.get(t.name)!) + keywordScore(userText, t.name, t.description) * 0.05,
    }));
  } catch {
    scored = rest.map((t) => ({ name: t.name, score: keywordScore(userText, t.name, t.description) }));
  }
  scored.sort((a, b) => b.score - a.score);
  const room = Math.max(0, budget - always.length);
  return [...always, ...scored.slice(0, room).map((s) => s.name)];
}

export function clearToolEmbedCache() {
  embedCache.clear();
}

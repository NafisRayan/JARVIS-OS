import { safeFetch } from "@/lib/safe-fetch";
import { getActiveProvider } from "@/lib/providers";

/** Cosine similarity between two equal-length vectors. */
export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Embed texts with the active OpenAI-compatible provider ({baseUrl}/embeddings).
 * Returns null when no embeddings model is configured or the call fails —
 * callers must fall back to keyword search rather than erroring: embeddings
 * are an enhancement, not a hard dependency.
 */
export async function embed(texts: string[]): Promise<number[][] | null> {
  if (!texts.length) return [];
  const provider = await getActiveProvider();
  if (!provider.embeddingsModel || !provider.baseUrl || (!provider.apiKey && provider.kind !== "ollama")) return null;
  try {
    // SSRF guard: baseUrl is user-configured; re-checked on every redirect hop.
    const res = await safeFetch(`${provider.baseUrl}/embeddings`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : {}),
      },
      body: JSON.stringify({ model: provider.embeddingsModel, input: texts }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: Array<{ embedding?: number[]; index?: number }> };
    const rows = json.data ?? [];
    if (rows.length !== texts.length || rows.some((r) => !Array.isArray(r.embedding))) return null;
    // Provider order is not guaranteed — re-sort by index.
    return rows
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map((r) => r.embedding as number[]);
  } catch {
    return null;
  }
}

/** Split text into overlapping chunks (~1000 chars, 100 overlap) at paragraph/sentence boundaries. */
export function chunkText(text: string, size = 1000, overlap = 100): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= size) return clean ? [clean] : [];
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);
    if (end < clean.length) {
      // Prefer breaking at a sentence/word boundary inside the overlap zone.
      const slice = clean.slice(start, end);
      const breakAt = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("! "), slice.lastIndexOf("? "));
      if (breakAt > size * 0.5) end = start + breakAt + 1;
    }
    chunks.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    start = end - overlap;
  }
  return chunks;
}

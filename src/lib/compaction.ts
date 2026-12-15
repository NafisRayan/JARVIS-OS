import type { UIMessage } from "ai";

/* Context compaction (OGAM contextCompaction): when a conversation nears the
 * model's window, older turns are replaced by one summary message. */

export const COMPACT_THRESHOLD = 0.7;
export const KEEP_RECENT = 6;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** System prompt + memories + tool schemas the request also carries. */
export const FIXED_ALLOWANCE = 2500;

function messageText(m: UIMessage): string {
  return m.parts
    .map((p) => {
      if (p.type === "text" || p.type === "reasoning") return p.text;
      if (p.type.startsWith("tool-") || p.type === "dynamic-tool") {
        const t = p as { input?: unknown; output?: unknown };
        return JSON.stringify([t.input ?? null, t.output ?? null]);
      }
      return "";
    })
    .join(" ");
}

export function estimateMessages(messages: UIMessage[]): number {
  return FIXED_ALLOWANCE + messages.reduce((n, m) => n + estimateTokens(messageText(m)) + 4, 0);
}

const cache = new Map<string, string>();

export function clearCompactionCache() {
  cache.clear();
}

export async function compactIfNeeded(
  messages: UIMessage[],
  contextWindow: number,
  summarize: (msgs: UIMessage[]) => Promise<string>,
): Promise<UIMessage[]> {
  if (messages.length <= KEEP_RECENT) return messages;
  if (estimateMessages(messages) <= contextWindow * COMPACT_THRESHOLD) return messages;

  const older = messages.slice(0, messages.length - KEEP_RECENT);
  const recent = messages.slice(messages.length - KEEP_RECENT);
  const key = `${older.length}:${older[older.length - 1]?.id ?? ""}`;
  let summary = cache.get(key);
  if (summary === undefined) {
    summary = (await summarize(older)).trim();
    cache.set(key, summary);
    if (cache.size > 200) cache.delete(cache.keys().next().value as string);
  }
  const summaryMsg: UIMessage = {
    id: `compact-${key}`,
    role: "system",
    parts: [{ type: "text", text: `Earlier conversation summary: ${summary}` }],
  };
  return [summaryMsg, ...recent];
}

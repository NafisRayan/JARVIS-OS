/* Per-reply generation stats (OGAM "GenerationMeta"): time to first token,
 * decode speed, token count, share of the context window, and where it ran. */

export type GenMeta = {
  ttftMs: number;
  tokPerSec: number;
  outputTokens: number;
  contextPct: number;
  ranOn: string;
};

export function computeMeta(input: {
  startMs: number;
  firstTokenMs?: number;
  endMs: number;
  inputTokens?: number;
  outputTokens?: number;
  contextWindow: number;
  providerName: string;
  model: string;
}): GenMeta {
  const first = input.firstTokenMs ?? input.endMs;
  const outputTokens = Math.max(0, input.outputTokens ?? 0);
  const decodeSec = (input.endMs - first) / 1000;
  const tokPerSec = decodeSec > 0 ? Math.round((outputTokens / decodeSec) * 10) / 10 : 0;
  const used = (input.inputTokens ?? 0) + outputTokens;
  const contextPct =
    input.contextWindow > 0 ? Math.min(100, Math.round((used / input.contextWindow) * 100)) : 0;
  return {
    ttftMs: Math.max(0, first - input.startMs),
    tokPerSec,
    outputTokens,
    contextPct,
    ranOn: `${input.providerName} (${input.model})`,
  };
}

export function formatMeta(m: GenMeta): string {
  return [
    `${m.tokPerSec} tok/s`,
    `first word ${(m.ttftMs / 1000).toFixed(2)}s`,
    `${m.outputTokens} tokens`,
    `${m.contextPct}% context`,
    m.ranOn,
  ].join(" · ");
}

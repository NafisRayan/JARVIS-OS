import { generateText } from "ai";

/* Writing tools (OGAM "Scribe" equivalent): rewrite text in a chosen mode,
 * returning only the rewritten text. */

export const WRITING_MODES = [
  "improve",
  "fix_grammar",
  "shorter",
  "longer",
  "formal",
  "casual",
  "bullet_points",
] as const;
export type WritingMode = (typeof WRITING_MODES)[number] | `translate:${string}`;

export const MAX_WRITING_CHARS = 20_000;

const PROMPTS: Record<(typeof WRITING_MODES)[number], string> = {
  improve: "Improve the clarity, flow and word choice of the text while keeping its meaning and voice.",
  fix_grammar: "Fix spelling, grammar and punctuation only. Change nothing else.",
  shorter: "Make the text noticeably shorter while keeping every key point.",
  longer: "Expand the text with relevant detail while keeping its meaning and tone.",
  formal: "Rewrite the text in a professional, formal tone.",
  casual: "Rewrite the text in a relaxed, friendly, casual tone.",
  bullet_points: "Rewrite the text as concise bullet points (one idea per bullet, using '- ').",
};

export function isWritingMode(m: string): m is WritingMode {
  return (WRITING_MODES as readonly string[]).includes(m) || /^translate:[\p{L} -]{2,40}$/u.test(m);
}

export function instructionFor(mode: WritingMode): string {
  if (mode.startsWith("translate:")) {
    return `Translate the text into ${mode.slice("translate:".length).trim()}. Keep formatting.`;
  }
  return PROMPTS[mode as (typeof WRITING_MODES)[number]];
}

export function cleanRewrite(text: string): string {
  let t = text.trim();
  t = t.replace(/^(here(?:'s| is) (?:the )?(?:rewritten|improved|revised|translated)[^:\n]*:\s*)/i, "");
  const pairs: Array<[string, string]> = [
    ['"', '"'],
    ["“", "”"],
    ["'", "'"],
    ["```", "```"],
  ];
  for (const [a, b] of pairs) {
    if (t.length > a.length + b.length && t.startsWith(a) && t.endsWith(b)) {
      t = t.slice(a.length, t.length - b.length).trim();
    }
  }
  return t;
}

export async function rewrite(
  text: string,
  mode: WritingMode,
  model: Parameters<typeof generateText>[0]["model"],
): Promise<string> {
  if (!text.trim()) throw new Error("Text is empty");
  if (text.length > MAX_WRITING_CHARS) throw new Error(`Text too long (max ${MAX_WRITING_CHARS} chars)`);
  const { text: out } = await generateText({
    model,
    system:
      `${instructionFor(mode)} Reply with ONLY the resulting text — no preamble, no quotes, no explanation.`,
    prompt: text,
    maxOutputTokens: Math.min(8000, Math.ceil(text.length / 2) + 600),
  });
  return cleanRewrite(out);
}

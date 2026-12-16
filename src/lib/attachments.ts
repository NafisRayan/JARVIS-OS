import { extractDocumentText } from "@/lib/documents";

/* Inline chat attachments: PDF/text/code/data files up to 2 MB are turned
 * into a text block injected into the user's message (not stored in the KB
 * unless the user saves them). */

export const MAX_ATTACHMENT_BYTES = 2_000_000;
export const ATTACH_CONTEXT_SHARE = 0.25;

const TEXT_EXT =
  /\.(txt|md|markdown|json|csv|tsv|xml|yaml|yml|toml|ini|log|html|css|js|jsx|ts|tsx|mjs|cjs|py|rb|go|rs|java|kt|c|h|cpp|hpp|cs|php|sh|ps1|sql|swift|dart|lua|r|vue|svelte)$/i;

export function isSupportedAttachment(name: string, mime: string): boolean {
  return (
    mime === "application/pdf" ||
    name.toLowerCase().endsWith(".pdf") ||
    mime.startsWith("text/") ||
    mime === "application/json" ||
    TEXT_EXT.test(name)
  );
}

export function truncateForContext(text: string, contextWindow: number): { text: string; truncated: boolean } {
  const maxChars = Math.max(2000, Math.floor(contextWindow * ATTACH_CONTEXT_SHARE * 4));
  if (text.length <= maxChars) return { text, truncated: false };
  return { text: `${text.slice(0, maxChars)}\n…[truncated]`, truncated: true };
}

export async function attachmentToText(
  name: string,
  mime: string,
  raw: Uint8Array,
  contextWindow: number,
): Promise<{ block: string; truncated: boolean }> {
  if (raw.byteLength > MAX_ATTACHMENT_BYTES) throw new Error("File too large (max 2 MB)");
  if (!isSupportedAttachment(name, mime)) throw new Error("Unsupported file type");
  const effectiveMime = mime.startsWith("text/") || mime === "application/pdf" || mime === "application/json" ? mime : "text/plain";
  const { text } = await extractDocumentText(name, effectiveMime, raw);
  if (!text) throw new Error("No readable text in file");
  const t = truncateForContext(text, contextWindow);
  return { block: `[Attached: ${name}]\n${t.text}`, truncated: t.truncated };
}

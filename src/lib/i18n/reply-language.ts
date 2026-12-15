/* Server-safe: UI language → system-prompt instruction for the reply language. */
const LANGUAGE_NAMES: Record<string, string> = {
  bn: "Bangla",
  hi: "Hindi",
  es: "Spanish",
  fr: "French",
  de: "German",
  ar: "Arabic",
};

/** English (or unknown) needs no instruction. */
export function replyLanguageInstruction(lang: string | undefined): string {
  const name = lang ? LANGUAGE_NAMES[lang] : undefined;
  return name ? `Reply in ${name} unless the user writes in another language.` : "";
}

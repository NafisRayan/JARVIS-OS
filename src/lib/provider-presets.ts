/** Client-safe provider constants (no db import), shared by the server
 * profile store and the Settings forms. */

export const PROVIDER_KINDS = ["openai", "openrouter", "ollama", "groq", "other"] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];

/** Base URL each "kind" preset fills into the form ("other" = type your own). */
export const PROVIDER_PRESETS: Record<ProviderKind, { label: string; baseUrl: string }> = {
  openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1" },
  openrouter: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1" },
  ollama: { label: "Ollama", baseUrl: "http://localhost:11434/v1" },
  groq: { label: "Groq", baseUrl: "https://api.groq.com/openai/v1" },
  other: { label: "Other (OpenAI-compatible)", baseUrl: "" },
};

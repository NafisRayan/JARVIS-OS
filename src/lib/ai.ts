import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { extractReasoningMiddleware, wrapLanguageModel } from "ai";
import { getActiveProvider, isProviderConfigured, PROVIDER_NOT_CONFIGURED, type Provider } from "@/lib/providers";

/* Creates an AI SDK chat model from the active provider profile (or the legacy
 * settings when no profile exists). Works with any OpenAI-compatible API:
 * Groq, OpenRouter, Ollama, OpenAI, ... Pass `provider` when the caller has
 * already resolved it, so flags and model come from the same read.
 * Reasoning-capable profiles get <think>…</think> extraction so inline
 * thinking renders as a reasoning part instead of answer text. */
export async function getChatModel(provider?: Provider) {
  const p = provider ?? (await getActiveProvider());
  if (!isProviderConfigured(p)) throw new Error(PROVIDER_NOT_CONFIGURED);
  const client = createOpenAICompatible({
    name: "provider",
    baseURL: p.baseUrl,
    // Ollama ignores the key, but the SDK wants a non-empty bearer.
    apiKey: p.apiKey || "ollama",
  });
  const model = client.chatModel(p.model);
  return p.reasoningCapable
    ? wrapLanguageModel({ model, middleware: extractReasoningMiddleware({ tagName: "think" }) })
    : model;
}

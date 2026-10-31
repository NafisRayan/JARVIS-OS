import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { getSettings } from "@/lib/settings";

/* Creates an AI SDK chat model from the user's OpenAI-compatible provider
 * settings (works with Groq, OpenRouter, Ollama, OpenAI, ...). */
export async function getChatModel() {
  const s = await getSettings();
  if (!s.baseUrl || !s.apiKey || !s.model) {
    throw new Error(
      "AI provider is not configured. Open Settings and add a base URL, API key and model.",
    );
  }
  const provider = createOpenAICompatible({
    name: "provider",
    baseURL: s.baseUrl,
    apiKey: s.apiKey,
  });
  return provider.chatModel(s.model);
}

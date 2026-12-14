/* Provider failure classification + advice cards (OGAM ModelFailureCard /
 * smaller-model offer, adapted to provider profiles). */

export type ProviderErrorKind =
  | "unreachable"
  | "auth"
  | "rate_limit"
  | "context_overflow"
  | "model_not_found"
  | "unknown";

export function classifyProviderError(e: unknown): ProviderErrorKind {
  const err = e as { status?: number; statusCode?: number; code?: string; message?: string; cause?: unknown };
  const status = err?.statusCode ?? err?.status;
  const msg = `${err?.message ?? ""} ${String((err?.cause as { code?: string })?.code ?? "")} ${err?.code ?? ""}`.toLowerCase();
  if (/context length|context window|maximum context|too many tokens|context_length_exceeded|prompt is too long/.test(msg))
    return "context_overflow";
  if (status === 401 || status === 403 || /unauthori[sz]ed|invalid api key|incorrect api key/.test(msg)) return "auth";
  if (status === 429 || /rate limit|too many requests|quota/.test(msg)) return "rate_limit";
  if (status === 404 || /model.*not found|no such model|does not exist/.test(msg)) return "model_not_found";
  if (/econnrefused|enotfound|etimedout|fetch failed|network|socket hang up|unreachable|eai_again/.test(msg))
    return "unreachable";
  return "unknown";
}

export type Advice = {
  kind: ProviderErrorKind;
  title: string;
  body: string;
  action?: { label: string; switchToProviderId?: number };
};

export function adviceFor(
  kind: ProviderErrorKind,
  provider: { name: string; model: string },
  others: Array<{ id: number; name: string }> = [],
): Advice {
  const alt = others[0];
  const switchAction = alt ? { label: `Switch to ${alt.name}`, switchToProviderId: alt.id } : undefined;
  switch (kind) {
    case "unreachable":
      return { kind, title: `${provider.name} is unreachable`, body: "Check the base URL and your connection.", action: switchAction };
    case "auth":
      return { kind, title: `${provider.name} rejected the API key`, body: "Update the key in Settings → Providers." };
    case "rate_limit":
      return { kind, title: `${provider.name} is rate limiting`, body: "Wait a moment, or use another profile.", action: switchAction };
    case "context_overflow":
      return {
        kind,
        title: "This chat is too long for the model",
        body: "Start a new chat, or switch to a larger-context profile.",
        action: switchAction,
      };
    case "model_not_found":
      return { kind, title: `Model "${provider.model}" not found`, body: "Pick another model in Settings → Providers." };
    default:
      return { kind, title: "The provider returned an error", body: "Try again, or switch profile.", action: switchAction };
  }
}

export const TIPS: string[] = [
  "Tip: say “remind me at 6pm to…” and JARVIS sets a reminder.",
  "Tip: Deep Research mode runs multi-step cited searches.",
  "Tip: drop a PDF in the composer to ask about it.",
  "Tip: projects give chats their own instructions and documents.",
  "Tip: personas can have their own memory and voice.",
  "Tip: select text and use Improve to rewrite it.",
  "Tip: Ctrl+K starts a new chat, Esc stops a reply.",
  "Tip: pair your phone from Settings → Devices with a QR code.",
  "Tip: the gallery keeps every generated image — restyle any of them.",
  "Tip: scheduled agents can brief you every morning.",
];

import type { Provider } from "@/lib/providers";

/** GET <baseUrl>/models with a 3 s timeout. */
export async function checkProviderHealth(
  p: Pick<Provider, "baseUrl" | "apiKey">,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const start = Date.now();
  try {
    const res = await fetchFn(`${p.baseUrl.replace(/\/+$/, "")}/models`, {
      headers: p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {},
      signal: AbortSignal.timeout(3000),
    });
    const latencyMs = Date.now() - start;
    if (res.status === 401 || res.status === 403) return { ok: false, latencyMs, error: "auth" };
    return res.ok ? { ok: true, latencyMs } : { ok: false, latencyMs, error: `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: err instanceof Error && /timeout|abort/i.test(err.message) ? "timeout" : "unreachable" };
  }
}

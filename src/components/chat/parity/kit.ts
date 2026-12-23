/* Fetch helpers shared by the parity sections. */

/** JSON request; throws with the server error message on a failed response. */
export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    ...(json !== undefined
      ? { body: JSON.stringify(json), headers: { "Content-Type": "application/json", ...(rest.headers ?? {}) } }
      : {}),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  return data;
}

/** PUT a partial settings patch (autosave). */
export function saveSettings(patch: Record<string, unknown>) {
  return api("/api/settings", { method: "PUT", json: patch });
}

export const JSON_HEADERS = { "Content-Type": "application/json" } as const;

/** Parse a JSON body, tolerating empty / non-JSON responses. */
export async function readJson<T>(res: Response): Promise<T | null> {
  return (await res.json().catch(() => null)) as T | null;
}

/** Pull `error` out of an API error body, or fall back. */
export function errorText(body: { error?: string } | null, fallback: string): string {
  return body?.error ?? fallback;
}

export function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

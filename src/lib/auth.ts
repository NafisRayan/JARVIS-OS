export const SESSION_COOKIE = "jarvis_session";

export function passphrase(): string {
  const configured = process.env.JARVIS_PASSPHRASE?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") return "";
  return "jarvis";
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Constant-time string comparison for secrets. Both sides are hashed first
 * so neither content nor length leaks through timing. */
export async function safeEqual(provided: string | null | undefined, expected: string): Promise<boolean> {
  if (!provided || !expected) return false;
  const [a, b] = await Promise.all([sha256Hex(provided), sha256Hex(expected)]);
  return constantTimeEqualHex(a, b);
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function expectedSessionToken(): Promise<string> {
  const secret = passphrase();
  if (!secret) return "";
  return sha256Hex(`jarvis:${secret}`);
}

export async function isValidSession(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  // Paired devices carry their own revocable token (see devices.ts).
  if (token.startsWith("d1.")) {
    const { validateDeviceToken } = await import("@/lib/devices");
    return (await validateDeviceToken(token)) !== null;
  }
  const expected = await expectedSessionToken();
  if (!expected) return false;
  return constantTimeEqualHex(token, expected);
}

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

/** Session lifetime. Enforced server-side (the expiry is inside the signed
 * token), not just by the cookie's maxAge. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TOKEN_PREFIX = "s1.";

/** HMAC key for session tokens. Mixes the optional server secret with the
 * passphrase, so changing either one revokes every outstanding session. */
function sessionKeyMaterial(): string {
  const secret = passphrase();
  if (!secret) return "";
  return `jarvis-session-v1\0${process.env.JARVIS_SECRET_KEY ?? ""}\0${secret}`;
}

async function hmacHex(keyMaterial: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(keyMaterial), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Issue a fresh signed owner-session token: `s1.<expiryMs>.<hmac>`.
 * Returns "" when no passphrase is configured (fail closed). */
export async function issueSessionToken(now: number = Date.now()): Promise<string> {
  const material = sessionKeyMaterial();
  if (!material) return "";
  const expiry = String(now + SESSION_TTL_MS);
  return `${TOKEN_PREFIX}${expiry}.${await hmacHex(material, `session:${expiry}`)}`;
}

export async function isValidSession(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  // Paired devices carry their own revocable token (see devices.ts).
  if (token.startsWith("d1.")) {
    const { validateDeviceToken } = await import("@/lib/devices");
    return (await validateDeviceToken(token)) !== null;
  }
  if (!token.startsWith(TOKEN_PREFIX)) return false;
  const material = sessionKeyMaterial();
  if (!material) return false;
  const [expiry, sig, ...rest] = token.slice(TOKEN_PREFIX.length).split(".");
  if (!expiry || !sig || rest.length > 0 || !/^\d{1,15}$/.test(expiry)) return false;
  if (Number(expiry) <= Date.now()) return false;
  return constantTimeEqualHex(sig, await hmacHex(material, `session:${expiry}`));
}

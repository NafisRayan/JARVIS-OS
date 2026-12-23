import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/* Secrets at rest: AES-256-GCM. Format `v1:<iv>:<tag>:<ct>` (base64 parts).
 * Key = SHA-256(JARVIS_SECRET_KEY || JARVIS_PASSPHRASE); the "jarvis" default is dev-only.
 * Legacy plaintext values are passed through by decryptSecret. */

const PREFIX = "v1:";

let warnedFallback = false;

function key(): Buffer {
  const explicit = process.env.JARVIS_SECRET_KEY?.trim();
  const passphrase = process.env.JARVIS_PASSPHRASE?.trim();
  const production = process.env.NODE_ENV === "production";
  // The well-known "jarvis" default is dev-only: in production a missing key
  // must fail loudly rather than encrypt with a guessable value.
  if (!explicit && !passphrase && production) {
    throw new Error("JARVIS_SECRET_KEY (or JARVIS_PASSPHRASE) must be set to encrypt secrets in production.");
  }
  if (!explicit && production && !warnedFallback) {
    warnedFallback = true;
    console.warn("[crypto] JARVIS_SECRET_KEY is not set; deriving the secrets key from JARVIS_PASSPHRASE. Set JARVIS_SECRET_KEY so a passphrase change does not orphan stored secrets.");
  }
  return createHash("sha256").update(explicit || passphrase || "jarvis").digest();
}

export function isEncrypted(value: string): boolean {
  return value.startsWith(PREFIX) && value.split(":").length === 4;
}

export function encryptSecret(plain: string): string {
  if (!plain) return "";
  if (isEncrypted(plain)) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${ct.toString("base64")}`;
}

export function decryptSecret(value: string): string {
  if (!value) return "";
  if (!isEncrypted(value)) return value; // legacy plaintext
  const [, ivB, tagB, ctB] = value.split(":");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(ivB, "base64"));
  decipher.setAuthTag(Buffer.from(tagB, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ctB, "base64")), decipher.final()]).toString("utf8");
}

let warnedDecrypt = false;

/** Decrypt, treating an unreadable value (rotated key / corruption) as unset.
 * Logs once per process so a rotated key is visible without spamming every request. */
export function safeDecryptSecret(value: string | undefined | null): string {
  try {
    return decryptSecret(value ?? "");
  } catch (err) {
    if (!warnedDecrypt) {
      warnedDecrypt = true;
      console.error("[crypto] a stored secret could not be read (rotated key, corrupt value, or no key configured); treating it as unset:", err instanceof Error ? err.message : err);
    }
    return "";
  }
}

/* JSON helpers for secret objects (MCP headers, OAuth tokens). */
export function encryptJson(value: unknown): string {
  return encryptSecret(JSON.stringify(value ?? null));
}
export function decryptJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(decryptSecret(value)) as T;
  } catch (err) {
    // Wrong/rotated key or corrupt value: surface it instead of silently
    // pretending the secret never existed.
    console.error("[crypto] decryptJson failed; using fallback:", err instanceof Error ? err.message : err);
    return fallback;
  }
}

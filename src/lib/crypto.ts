import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/* Secrets at rest: AES-256-GCM. Format `v1:<iv>:<tag>:<ct>` (base64 parts).
 * Key = SHA-256(JARVIS_SECRET_KEY || JARVIS_PASSPHRASE || "jarvis").
 * Legacy plaintext values are passed through by decryptSecret. */

const PREFIX = "v1:";

function key(): Buffer {
  const material =
    process.env.JARVIS_SECRET_KEY || process.env.JARVIS_PASSPHRASE || "jarvis";
  return createHash("sha256").update(material).digest();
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

/* JSON helpers for secret objects (MCP headers, OAuth tokens). */
export function encryptJson(value: unknown): string {
  return encryptSecret(JSON.stringify(value ?? null));
}
export function decryptJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(decryptSecret(value)) as T;
  } catch {
    return fallback;
  }
}

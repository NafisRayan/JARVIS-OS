import { and, eq, gt, lt } from "drizzle-orm";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { db } from "@/db";
import { authChallenges, webauthnCredentials } from "@/db/schema";

/* Passkey unlock (OGAM's planned biometric unlock): platform authenticators
 * (fingerprint, Face ID, Windows Hello). Single owner, so one user handle.
 * Challenges are single-use DB rows with a 5-minute TTL. */

export const CHALLENGE_TTL_MS = 5 * 60_000;
const USER_ID = new TextEncoder().encode("jarvis-owner");

export function rpFrom(origin: string): { rpID: string; origin: string } {
  const u = new URL(process.env.APP_URL || origin);
  return { rpID: u.hostname, origin: u.origin };
}

async function saveChallenge(challenge: string, now = Date.now()) {
  await db.delete(authChallenges).where(lt(authChallenges.expiresAt, new Date(now)));
  await db.insert(authChallenges).values({ challenge, expiresAt: new Date(now + CHALLENGE_TTL_MS) });
}

/** Single-use: deletes the row; true only if it existed and was unexpired. */
export async function consumeChallenge(challenge: string, now = Date.now()): Promise<boolean> {
  const rows = await db
    .delete(authChallenges)
    .where(and(eq(authChallenges.challenge, challenge), gt(authChallenges.expiresAt, new Date(now))))
    .returning();
  return rows.length > 0;
}

export async function listCredentials() {
  try {
    return await db
      .select({ id: webauthnCredentials.id, name: webauthnCredentials.name, createdAt: webauthnCredentials.createdAt })
      .from(webauthnCredentials);
  } catch {
    return [];
  }
}

export async function deleteCredential(id: string) {
  return (await db.delete(webauthnCredentials).where(eq(webauthnCredentials.id, id)).returning()).length > 0;
}

export async function registrationOptions(reqOrigin: string) {
  const { rpID } = rpFrom(reqOrigin);
  const existing = await listCredentials();
  const opts = await generateRegistrationOptions({
    rpName: "JARVIS",
    rpID,
    userName: "owner",
    userID: USER_ID,
    userDisplayName: "JARVIS owner",
    attestationType: "none",
    excludeCredentials: existing.map((c) => ({ id: c.id })),
    authenticatorSelection: { residentKey: "preferred", userVerification: "required", authenticatorAttachment: "platform" },
    supportedAlgorithmIDs: [-7, -257],
  });
  await saveChallenge(opts.challenge);
  return opts;
}

export async function verifyRegistration(reqOrigin: string, response: RegistrationResponseJSON, name = "Passkey") {
  const { rpID, origin } = rpFrom(reqOrigin);
  const verification = await verifyRegistrationResponse({
    response,
    expectedChallenge: (c) => consumeChallenge(c),
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
    supportedAlgorithmIDs: [-7, -257],
  });
  if (!verification.verified) return false;
  const cred = verification.registrationInfo.credential;
  await db.insert(webauthnCredentials).values({
    id: cred.id,
    publicKey: Buffer.from(cred.publicKey).toString("base64"),
    alg: -7,
    counter: cred.counter,
    name: name.slice(0, 64),
  });
  return true;
}

export async function authenticationOptions(reqOrigin: string) {
  const { rpID } = rpFrom(reqOrigin);
  const creds = await listCredentials();
  const opts = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: creds.map((c) => ({ id: c.id })),
  });
  await saveChallenge(opts.challenge);
  return { ...opts, available: creds.length > 0 };
}

export async function verifyAuthentication(reqOrigin: string, response: AuthenticationResponseJSON): Promise<boolean> {
  const { rpID, origin } = rpFrom(reqOrigin);
  const [row] = await db.select().from(webauthnCredentials).where(eq(webauthnCredentials.id, response.id));
  if (!row) return false;
  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: (c) => consumeChallenge(c),
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
    credential: { id: row.id, publicKey: new Uint8Array(Buffer.from(row.publicKey, "base64")), counter: row.counter },
  });
  if (!verification.verified) return false;
  const next = verification.authenticationInfo.newCounter;
  // counter must only increase (0 = authenticator doesn't count, e.g. many platform passkeys)
  if (row.counter > 0 && next <= row.counter) return false;
  await db.update(webauthnCredentials).set({ counter: next }).where(eq(webauthnCredentials.id, row.id));
  return true;
}

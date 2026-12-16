import { google } from "googleapis";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { documents, gmailTokens } from "@/db/schema";
import { ingestDocument } from "@/lib/tools/documents";

export function gmailRedirectUri(): string {
  const appUrl = process.env.APP_URL;
  if (!appUrl) throw new Error("APP_URL env var is not set (required for Gmail OAuth)");
  return `${appUrl.replace(/\/+$/, "")}/api/gmail/callback`;
}

function oauth2Client() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error(
      "Gmail is not configured: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (see README)",
    );
  }
  return new google.auth.OAuth2(clientId, clientSecret, gmailRedirectUri());
}

/** OAuth `state` is echoed by Google and verified in the callback against an
 * HttpOnly cookie set here — without it a cross-site navigation could link an
 * attacker's Google account into the victim's JARVIS (OAuth CSRF). */
export const OAUTH_STATE_COOKIE = "jarvis_oauth_state";

export function gmailAuthUrl(state: string): string {
  const client = oauth2Client();
  return client.generateAuthUrl({
    access_type: "offline",
    state,
    scope: [
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/gmail.compose",
      // send_email (approval-gated) — owners connected before this scope
      // existed must re-connect Google once.
      "https://www.googleapis.com/auth/gmail.send",
      "https://www.googleapis.com/auth/calendar.readonly",
      "https://www.googleapis.com/auth/tasks",
    ],
    prompt: "consent",
  });
}

async function loadTokens() {
  const rows = await db.select().from(gmailTokens).where(eq(gmailTokens.id, 1));
  return rows[0] ?? null;
}

async function saveTokens(tokens: {
  access_token?: string | null;
  refresh_token?: string | null;
  expiry_date?: number | null;
}) {
  const existing = await loadTokens();
  const values = {
    id: 1,
    accessToken: tokens.access_token ?? existing?.accessToken ?? "",
    refreshToken: tokens.refresh_token ?? existing?.refreshToken ?? "",
    expiry: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
    updatedAt: new Date(),
  };
  await db
    .insert(gmailTokens)
    .values(values)
    .onConflictDoUpdate({ target: gmailTokens.id, set: values });
}

export async function exchangeCodeForTokens(code: string): Promise<void> {
  const client = oauth2Client();
  const { tokens } = await client.getToken(code);
  await saveTokens(tokens);
}

export async function isConnected(): Promise<boolean> {
  const tokens = await loadTokens();
  return Boolean(tokens?.refreshToken || tokens?.accessToken);
}

export async function getAuthorizedClient() {
  const tokens = await loadTokens();
  if (!tokens) throw new Error("Gmail not connected");
  const client = oauth2Client();
  client.setCredentials({
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    expiry_date: tokens.expiry?.getTime(),
  });
  const now = Date.now();
  if (tokens.expiry && tokens.expiry.getTime() < now + 60_000) {
    const { credentials } = await client.refreshAccessToken();
    await saveTokens(credentials);
  }
  return client;
}

export type GmailSummary = {
  id: string;
  from: string;
  subject: string;
  snippet: string;
  date: string;
};

type LoosePart = {
  body?: { data?: string | null } | null;
  mimeType?: string | null;
  parts?: LoosePart[] | null;
};

function header(
  msg: { payload?: { headers?: Array<{ name?: string | null; value?: string | null }> | null } | null },
  name: string,
): string {
  return (
    msg.payload?.headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? ""
  );
}

/** Plain-text body of a full-format message: concatenated text/plain parts,
 * falling back to the snippet. Shared by readEmail and syncEmailHistory. */
function messageBodyText(msg: { payload?: unknown; snippet?: string | null }): string {
  const parts: string[] = [];
  const walk = (part: LoosePart | undefined | null) => {
    if (!part) return;
    if (part.mimeType === "text/plain" && part.body?.data) {
      parts.push(Buffer.from(part.body.data, "base64url").toString("utf8"));
    }
    for (const child of part.parts ?? []) walk(child);
  };
  walk(msg.payload as LoosePart | undefined | null);
  return parts.join("\n").slice(0, 8000) || msg.snippet || "(empty)";
}

export async function listRecentEmails(count = 10): Promise<GmailSummary[]> {
  const client = await getAuthorizedClient();
  const gmail = google.gmail({ version: "v1", auth: client });
  const list = await gmail.users.messages.list({ userId: "me", labelIds: ["INBOX"], maxResults: count });
  const ids = (list.data.messages ?? []).map((m) => m.id!).filter(Boolean);
  // One 404 (message listed then expunged) must not reject the whole listing.
  const settled = await Promise.allSettled(
    ids.map((id) => gmail.users.messages.get({ userId: "me", id, format: "metadata" })),
  );
  return settled.flatMap((r, i) => {
    if (r.status !== "fulfilled") return [];
    const msg = r.value;
    return [
      {
        id: ids[i]!,
        from: header(msg.data, "From"),
        subject: header(msg.data, "Subject"),
        snippet: msg.data.snippet ?? "",
        date: header(msg.data, "Date"),
      },
    ];
  });
}

export async function readEmail(gmailId: string): Promise<string> {
  const client = await getAuthorizedClient();
  const gmail = google.gmail({ version: "v1", auth: client });
  const msg = await gmail.users.messages.get({ userId: "me", id: gmailId, format: "full" });
  return [
    `From: ${header(msg.data, "From")}`,
    `Subject: ${header(msg.data, "Subject")}`,
    `Date: ${header(msg.data, "Date")}`,
    "",
    messageBodyText(msg.data),
  ].join("\n");
}

/** Wall-clock budget for one history sync. googleapis requests can't take abort
 * signals, so the sync bounds itself with concurrency caps and this deadline —
 * past it, partial counts are returned instead of erroring. */
const SYNC_TIME_BUDGET_MS = 60_000;
const SYNC_BATCH = 10;

/**
 * Index recent mail into the documents RAG store so search_documents can find
 * it ("find that email about X"). Idempotent: each message becomes a document
 * named `gmail-<messageId>`, and already-indexed ids are skipped without
 * re-fetching. A single failed message (e.g. listed then expunged → 404) is
 * isolated per-item like in listRecentEmails.
 */
export async function syncEmailHistory(count = 100): Promise<{ indexed: number; skipped: number }> {
  const capped = Math.min(Math.max(Math.trunc(count) || 0, 1), 200);
  const client = await getAuthorizedClient();
  const gmail = google.gmail({ version: "v1", auth: client });
  // No INBOX label filter: index all mail, not just inbox conversations.
  const list = await gmail.users.messages.list({ userId: "me", maxResults: capped });
  const ids = (list.data.messages ?? []).map((m) => m.id!).filter(Boolean);
  if (!ids.length) return { indexed: 0, skipped: 0 };

  // Idempotency: batch-check which messages already exist as documents.
  const names = ids.map((id) => `gmail-${id}`);
  const alreadyIndexed = new Set<string>();
  for (let i = 0; i < names.length; i += 100) {
    const rows = await db
      .select({ name: documents.name })
      .from(documents)
      .where(inArray(documents.name, names.slice(i, i + 100)));
    for (const row of rows) alreadyIndexed.add(row.name);
  }
  const fresh = ids.filter((id) => !alreadyIndexed.has(`gmail-${id}`));

  const deadline = Date.now() + SYNC_TIME_BUDGET_MS;
  let indexed = 0;
  for (let i = 0; i < fresh.length; i += SYNC_BATCH) {
    if (Date.now() >= deadline) break; // over budget: return partial counts
    // Batch the fan-out so 200 fetches don't open 200 sockets at once.
    const settled = await Promise.allSettled(
      fresh.slice(i, i + SYNC_BATCH).map(async (id) => {
        const msg = await gmail.users.messages.get({ userId: "me", id, format: "full" });
        const text = [
          `From: ${header(msg.data, "From")}`,
          `Subject: ${header(msg.data, "Subject")}`,
          `Date: ${header(msg.data, "Date")}`,
          "",
          messageBodyText(msg.data),
        ].join("\n");
        await ingestDocument({ name: `gmail-${id}`, mime: "message/rfc822", text });
      }),
    );
    for (const r of settled) if (r.status === "fulfilled") indexed++;
  }
  return { indexed, skipped: ids.length - fresh.length };
}

/** Header values must be a single line — CR/LF would let a value inject
 * extra headers (e.g. Bcc). Non-ASCII subjects use RFC 2047 encoding. */
function headerValue(v: string): string {
  return v.replace(/[\r\n]+/g, " ").trim();
}

function encodeSubject(subject: string): string {
  const s = headerValue(subject);
  return /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`;
}

function mimeMessage(to: string, subject: string, body: string): string {
  const lines = [
    `To: ${headerValue(to)}`,
    `Subject: ${encodeSubject(subject)}`,
    "Content-Type: text/plain; charset=UTF-8",
    "",
    body,
  ];
  return Buffer.from(lines.join("\r\n")).toString("base64url");
}

export async function createDraft(input: {
  to: string;
  subject: string;
  body: string;
}): Promise<string> {
  const client = await getAuthorizedClient();
  const gmail = google.gmail({ version: "v1", auth: client });
  const draft = await gmail.users.drafts.create({
    userId: "me",
    requestBody: { message: { raw: mimeMessage(input.to, input.subject, input.body) } },
  });
  return JSON.stringify({ ok: true, draftId: draft.data.id, note: "Draft saved to Gmail Drafts folder." });
}

/** Send an email (only called after the owner approved the exact payload in
 * chat — see APPROVAL_TOOLS in chat-tools.ts). */
export async function sendEmail(input: { to: string; subject: string; body: string }): Promise<string> {
  const client = await getAuthorizedClient();
  const gmail = google.gmail({ version: "v1", auth: client });
  try {
    const sent = await gmail.users.messages.send({
      userId: "me",
      requestBody: { raw: mimeMessage(input.to, input.subject, input.body) },
    });
    return JSON.stringify({ ok: true, messageId: sent.data.id, note: `Email sent to ${input.to}.` });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/insufficient|scope|403/i.test(msg)) {
      return JSON.stringify({ ok: false, error: "Sending needs the gmail.send permission — reconnect Google in Settings." });
    }
    throw err;
  }
}

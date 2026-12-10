import { google } from "googleapis";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { gmailTokens } from "@/db/schema";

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
  const parts: string[] = [];
  const walk = (part: LoosePart | undefined | null) => {
    if (!part) return;
    if (part.mimeType === "text/plain" && part.body?.data) {
      parts.push(Buffer.from(part.body.data, "base64url").toString("utf8"));
    }
    for (const child of part.parts ?? []) walk(child);
  };
  walk(msg.data.payload as LoosePart | null | undefined);
  const body = parts.join("\n").slice(0, 8000) || msg.data.snippet || "(empty)";
  return [
    `From: ${header(msg.data, "From")}`,
    `Subject: ${header(msg.data, "Subject")}`,
    `Date: ${header(msg.data, "Date")}`,
    "",
    body,
  ].join("\n");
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

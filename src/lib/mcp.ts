import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { ToolSet } from "ai";
import { auth, createMCPClient, type OAuthClientProvider } from "@ai-sdk/mcp";
import { db } from "@/db";
import { mcpServers } from "@/db/schema";
import { decryptJson, encryptJson } from "@/lib/crypto";
import { assertPublicUrl } from "@/lib/safe-fetch";

/* MCP client tools (OGAM Pro "MCP servers"): remote HTTP/SSE MCP servers the
 * owner adds in Settings. Their tools join the agent namespaced as
 * mcp_<server>_<tool>; tools listed in writeTools require approval. OAuth
 * servers use a DB-backed OAuthClientProvider (tokens encrypted at rest). */

export const McpInput = z.object({
  name: z.string().trim().min(1).max(40),
  transport: z.enum(["http", "sse"]).default("http"),
  url: z.string().trim().url().max(2048),
  headers: z.record(z.string(), z.string().max(4096)).default({}),
  enabled: z.boolean().default(true),
  /** Tools needing approval. Default "*" = every tool (safe default); list
   * names instead to let read-only tools run without asking. */
  writeTools: z.array(z.string().max(128)).max(200).default(["*"]),
});

export type McpServer = typeof mcpServers.$inferSelect;
type OAuthState = {
  tokens?: Record<string, unknown>;
  client?: Record<string, unknown>;
  dynamic?: boolean;
  verifier?: string;
  state?: string;
  server?: Record<string, unknown>;
  authUrl?: string;
};

export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 24) || "server";

export function toolNameFor(server: string, tool: string): string {
  return `mcp_${slug(server)}_${tool.replace(/[^a-zA-Z0-9_-]/g, "_")}`.slice(0, 64);
}

export async function listMcpServers(): Promise<McpServer[]> {
  try {
    return await db.select().from(mcpServers).orderBy(asc(mcpServers.id));
  } catch {
    return [];
  }
}

export function publicServer(s: McpServer) {
  const oauth = decryptJson<OAuthState>(s.oauth, {});
  return {
    id: s.id,
    name: s.name,
    transport: s.transport,
    url: s.url,
    enabled: s.enabled,
    writeTools: parseList(s.writeTools),
    headerNames: Object.keys(decryptJson<Record<string, string>>(s.headers, {})),
    oauthConnected: Boolean(oauth.tokens),
    oauthPending: Boolean(oauth.authUrl && !oauth.tokens),
  };
}

function parseList(v: string): string[] {
  try {
    const p = JSON.parse(v);
    return Array.isArray(p) ? p.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export async function createMcpServer(input: z.input<typeof McpInput>) {
  const v = McpInput.parse(input);
  await assertPublicUrl(v.url);
  const [row] = await db
    .insert(mcpServers)
    .values({
      name: v.name,
      transport: v.transport,
      url: v.url,
      headers: encryptJson(v.headers),
      enabled: v.enabled,
      writeTools: JSON.stringify(v.writeTools),
    })
    .returning();
  return row;
}

export async function updateMcpServer(id: number, patch: Partial<z.input<typeof McpInput>>) {
  const v = McpInput.partial().parse(patch);
  const values: Partial<typeof mcpServers.$inferInsert> = {};
  if (v.name !== undefined) values.name = v.name;
  if (v.transport !== undefined) values.transport = v.transport;
  if (v.url !== undefined) {
    await assertPublicUrl(v.url);
    values.url = v.url;
  }
  if (v.headers !== undefined && Object.keys(v.headers).length) values.headers = encryptJson(v.headers);
  if (v.enabled !== undefined) values.enabled = v.enabled;
  if (v.writeTools !== undefined) values.writeTools = JSON.stringify(v.writeTools);
  if (!Object.keys(values).length) return (await db.select().from(mcpServers).where(eq(mcpServers.id, id)))[0] ?? null;
  return (await db.update(mcpServers).set(values).where(eq(mcpServers.id, id)).returning())[0] ?? null;
}

export async function deleteMcpServer(id: number) {
  return (await db.delete(mcpServers).where(eq(mcpServers.id, id)).returning()).length > 0;
}

/* ---------- OAuth ---------- */

function redirectUrl(): string {
  return `${(process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "")}/api/mcp/oauth/callback`;
}

export function oauthProvider(server: McpServer): OAuthClientProvider {
  let st = decryptJson<OAuthState>(server.oauth, {});
  const save = async (patch: Partial<OAuthState>) => {
    st = { ...st, ...patch };
    await db.update(mcpServers).set({ oauth: encryptJson(st) }).where(eq(mcpServers.id, server.id));
  };
  return {
    get redirectUrl() {
      return redirectUrl();
    },
    get clientMetadata() {
      return {
        client_name: "JARVIS",
        redirect_uris: [redirectUrl()],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      } as never;
    },
    tokens: () => st.tokens as never,
    saveTokens: (tokens) => save({ tokens: tokens as never, authUrl: undefined, verifier: undefined }),
    redirectToAuthorization: (url) => save({ authUrl: url.toString() }),
    saveCodeVerifier: (v) => save({ verifier: v }),
    codeVerifier: () => st.verifier ?? "",
    clientInformation: () => st.client as never,
    isClientInformationDynamicallyRegistered: () => Boolean(st.dynamic),
    saveClientInformation: (info) => save({ client: info as never, dynamic: true }),
    authorizationServerInformation: () => st.server as never,
    saveAuthorizationServerInformation: (info) => save({ server: info as never }),
    state: () => {
      const s = crypto.randomUUID();
      void save({ state: s });
      return s;
    },
    saveState: (s) => save({ state: s }),
    storedState: () => st.state,
    invalidateCredentials: (scope) =>
      save(
        scope === "all"
          ? { tokens: undefined, client: undefined, verifier: undefined, server: undefined }
          : scope === "tokens"
            ? { tokens: undefined }
            : scope === "client"
              ? { client: undefined, dynamic: false }
              : { verifier: undefined },
      ),
  };
}

/** Start OAuth: returns the authorization URL to open, or null when already authorized. */
export async function startMcpOAuth(id: number): Promise<string | null> {
  const [server] = await db.select().from(mcpServers).where(eq(mcpServers.id, id));
  if (!server) throw new Error("Unknown MCP server");
  const provider = oauthProvider(server);
  const result = await auth(provider, { serverUrl: server.url });
  if (result === "AUTHORIZED") return null;
  const [fresh] = await db.select().from(mcpServers).where(eq(mcpServers.id, id));
  return decryptJson<OAuthState>(fresh.oauth, {}).authUrl ?? null;
}

/** Finish OAuth from the callback: finds the server by stored state. */
export async function finishMcpOAuth(code: string, state: string, iss?: string): Promise<McpServer | null> {
  for (const server of await listMcpServers()) {
    const st = decryptJson<OAuthState>(server.oauth, {});
    if (st.state && st.state === state) {
      await auth(oauthProvider(server), { serverUrl: server.url, authorizationCode: code, callbackState: state, callbackIssuer: iss });
      return server;
    }
  }
  return null;
}

/* ---------- tools for the agent ---------- */

export const MCP_TIMEOUT_MS = 5000;

/** A hanging MCP server must not stall every chat turn. */
function withTimeout<T>(p: Promise<T>, ms: number, onLate: (v: T) => void): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  const timer = new Promise<never>((_, rej) => {
    t = setTimeout(() => rej(new Error(`timed out after ${ms} ms`)), ms);
  });
  p.then(onLate, () => {});
  return Promise.race([p, timer]).finally(() => clearTimeout(t));
}

export type LoadedMcp = { tools: ToolSet; writeTools: string[]; unavailable: string[]; close: () => Promise<void> };

export async function loadMcpTools(
  connect: typeof createMCPClient = createMCPClient,
): Promise<LoadedMcp> {
  const servers = (await listMcpServers()).filter((s) => s.enabled);
  const tools: ToolSet = {};
  const writeTools: string[] = [];
  const unavailable: string[] = [];
  const clients: Array<{ close: () => Promise<void> }> = [];
  await Promise.all(
    servers.map(async (s) => {
      try {
        const oauth = decryptJson<OAuthState>(s.oauth, {});
        const client = await withTimeout(connect({
          transport: {
            type: s.transport,
            url: s.url,
            headers: decryptJson<Record<string, string>>(s.headers, {}),
            ...(oauth.tokens || oauth.client ? { authProvider: oauthProvider(s) } : {}),
          },
        } as never), MCP_TIMEOUT_MS, () => {});
        clients.push(client as { close: () => Promise<void> });
        const list = (await withTimeout((client as { tools: () => Promise<ToolSet> }).tools(), MCP_TIMEOUT_MS, () => {})) as ToolSet;
        const writes = new Set(parseList(s.writeTools));
        for (const [name, t] of Object.entries(list)) {
          const full = toolNameFor(s.name, name);
          tools[full] = t;
          if (writes.has(name) || writes.has("*")) writeTools.push(full);
        }
      } catch (err) {
        unavailable.push(s.name);
        console.warn(`[mcp] server "${s.name}" unavailable:`, err instanceof Error ? err.message : err);
      }
    }),
  );
  return {
    tools,
    writeTools,
    unavailable,
    close: async () => {
      await Promise.allSettled(clients.map((c) => c.close()));
    },
  };
}

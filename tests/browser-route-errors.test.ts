import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ code: "42703" }));

vi.mock("@/lib/route-auth", () => ({ requireSession: async () => true, requireOwner: async () => true }));
vi.mock("@/lib/browser-agent", () => {
  // The shape Drizzle throws: the SQL in the message, the Postgres error as the cause.
  const fail = async () => {
    throw new Error('Failed query: select "secret_sql" from "browser_sessions"', {
      cause: Object.assign(new Error("db"), { code: state.code }),
    });
  };
  return {
    listBrowserSessions: fail,
    createBrowserSession: fail,
    updateBrowserSession: fail,
    deleteBrowserSession: fail,
    getBrowserSession: fail,
    getBrowserSessionMessages: fail,
    runManualBrowserAction: fail,
    async *streamBrowserTurn() {
      await fail();
    },
  };
});

import { POST as turn } from "@/app/api/browser/route";
import { DELETE, GET, PATCH, POST } from "@/app/api/browser/sessions/route";
import { POST as action } from "@/app/api/browser/sessions/[id]/actions/route";

const req = (method: string, body?: unknown, query = "") =>
  new Request(`http://localhost/api/browser/sessions${query}`, { method, body: body ? JSON.stringify(body) : undefined });

const routes: [string, () => Promise<Response>][] = [
  ["list", () => GET(req("GET"))],
  ["create", () => POST(req("POST", { name: "rr" }))],
  ["update", () => PATCH(req("PATCH", { id: 1, name: "x" }))],
  ["delete", () => DELETE(req("DELETE", undefined, "?id=1"))],
  ["action", () => action(req("POST", { action: "screenshot" }), { params: Promise.resolve({ id: "1" }) })],
  ["turn", () => turn(req("POST", { sessionId: 1, prompt: "go" }))],
];

describe("browser routes when the database query fails", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

  it.each(routes)("%s says that the schema is out of date", async (_name, call) => {
    state.code = "42703";
    const body = (await (await call()).json()) as { error?: string; message?: string };
    expect(body.error ?? body.message).toMatch(/schema is out of date.*db:push/);
  });

  it.each(routes)("%s does not expose the SQL of other failures", async (_name, call) => {
    state.code = "08006";
    const body = (await (await call()).json()) as { error?: string; message?: string };
    const text = body.error ?? body.message;
    expect(text).toBeTruthy();
    expect(text).not.toMatch(/Failed query|secret_sql/);
  });
});

import { describe, expect, it, vi } from "vitest";
import { requireThrowawayDb } from "../scripts/lib/throwaway.mjs";

function server(over: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = {
    "/api/diagnostics": { runtime: { db: "pglite" } },
    "/api/data/notes": { notes: [] },
    "/api/storage": { tables: [{ table: "messages", rows: 0 }] },
    "/api/providers": { providers: [] },
    "/api/settings": { apiKeySet: false, baseUrl: "" },
    "/api/projects": { projects: [] },
    ...Object.fromEntries(["todos", "memories", "reminders", "events"].map((k) => [`/api/data/${k}`, { [k]: [] }])),
    "/api/data/automations": { rules: [] },
    ...over,
  };
  const reply = (path: string) => ({ ok: () => path in data && data[path] !== 500, status: () => 500, json: async () => data[path] });
  return { get: async (url: string) => reply(url.replace("http://x", "")), post: vi.fn(async () => ({ ok: () => true })) };
}

describe("throwaway database guard", () => {
  it("accepts and marks an empty embedded database", async () => {
    const s = server();
    await requireThrowawayDb(s, "http://x");
    expect(s.post).toHaveBeenCalledOnce();
  });

  it.each([
    ["a hosted database", { "/api/diagnostics": { runtime: { db: "postgres" } } }, /postgres/],
    ["a chat", { "/api/storage": { tables: [{ table: "messages", rows: 2 }] } }, /messages \(2\)/],
    ["a provider", { "/api/providers": { providers: [{ id: 1 }] } }, /providers/],
    ["a to-do", { "/api/data/todos": { todos: [{ id: 1 }] } }, /todos/],
    ["a project", { "/api/projects": { projects: [{ id: 1 }] } }, /projects/],
    ["a saved key", { "/api/settings": { apiKeySet: true, baseUrl: "" } }, /settings/],
    ["missing tables", { "/api/data/notes": 500 }, /Create the tables/],
  ])("refuses %s without writing", async (_name, over, message) => {
    const s = server(over);
    await expect(requireThrowawayDb(s, "http://x")).rejects.toThrow(message);
    expect(s.post).not.toHaveBeenCalled();
  });
});

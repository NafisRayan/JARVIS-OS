import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getProvidersState,
  refreshProviders,
  resetProvidersStore,
  subscribeProviders,
  watchActiveProvider,
} from "@/components/chat/providers-store";
import { draftPayload, emptyDraft, errorMessage } from "@/components/chat/useProviders";

// Pure store logic behind the shared provider state: the shell keeps the chat
// header and Settings mounted together, so both must see every change.

const profile = (id: number, model: string, visionCapable = false) => ({
  id,
  name: `P${id}`,
  kind: "other" as const,
  baseUrl: "https://x.example/v1",
  apiKey: "" as const,
  apiKeySet: true,
  model,
  embeddingsModel: "",
  imageModel: "",
  videoModel: "",
  visionCapable,
  toolCapable: true,
  reasoningCapable: false,
  contextWindow: 8192,
  params: {},
  active: false,
});

function respond(list: ReturnType<typeof profile>[], activeId: number | null) {
  const a = list.find((p) => p.id === activeId);
  return new Response(
    JSON.stringify({
      providers: list,
      activeId,
      active: a
        ? { id: a.id, name: a.name, model: a.model, visionCapable: a.visionCapable, toolCapable: a.toolCapable }
        : { id: null, name: "Default", model: "legacy", visionCapable: false, toolCapable: true },
    }),
  );
}

beforeEach(() => resetProvidersStore());

describe("providers store", () => {
  it("refresh fills the shared state and notifies every subscriber", async () => {
    const a = vi.fn();
    const b = vi.fn();
    subscribeProviders(a);
    subscribeProviders(b);
    await refreshProviders(vi.fn(async () => respond([profile(1, "m1"), profile(2, "m2")], 2)) as typeof fetch);
    expect(getProvidersState().providers?.map((p) => p.id)).toEqual([1, 2]);
    expect(getProvidersState().activeId).toBe(2);
    expect(a).toHaveBeenCalled();
    expect(b).toHaveBeenCalled();
  });

  it("concurrent refreshes share one request", async () => {
    const fetchMock = vi.fn(async () => respond([profile(1, "m1")], 1));
    await Promise.all([refreshProviders(fetchMock as typeof fetch), refreshProviders(fetchMock as typeof fetch)]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a failed refresh keeps the last list and records the error", async () => {
    await refreshProviders(vi.fn(async () => respond([profile(1, "m1")], 1)) as typeof fetch);
    await refreshProviders(vi.fn(async () => new Response("{}", { status: 500 })) as typeof fetch);
    expect(getProvidersState().providers?.map((p) => p.id)).toEqual([1]);
    expect(getProvidersState().error).toMatch(/500/);
  });

  it("watchActiveProvider fires on switch, model edit, vision edit and delete — not on the first load", async () => {
    const seen: Array<[number | null, string, boolean]> = [];
    watchActiveProvider((a) => seen.push([a.id, a.model, a.visionCapable]));
    const load = (list: ReturnType<typeof profile>[], id: number | null) =>
      refreshProviders(vi.fn(async () => respond(list, id)) as typeof fetch);

    await load([profile(1, "m1"), profile(2, "m2")], 1); // baseline only
    expect(seen).toEqual([]);
    await load([profile(1, "m1"), profile(2, "m2")], 1); // no change
    expect(seen).toEqual([]);
    await load([profile(1, "m1"), profile(2, "m2", true)], 2); // activated in Settings
    await load([profile(1, "m1"), profile(2, "m2b", true)], 2); // model edited
    await load([profile(1, "m1"), profile(2, "m2b", false)], 2); // vision edited
    await load([], null); // all deleted → legacy settings
    expect(seen).toEqual([
      [2, "m2", true],
      [2, "m2b", true],
      [2, "m2b", false],
      [null, "legacy", false],
    ]);
  });

  it("an unsubscribed watcher stops firing", async () => {
    const cb = vi.fn();
    const stop = watchActiveProvider(cb);
    await refreshProviders(vi.fn(async () => respond([profile(1, "m1")], 1)) as typeof fetch);
    stop();
    await refreshProviders(vi.fn(async () => respond([profile(2, "m2")], 2)) as typeof fetch);
    expect(cb).not.toHaveBeenCalled();
  });
});

describe("profile form helpers", () => {
  it("draftPayload lets the context window be blank while editing but rejects it on save", () => {
    expect(draftPayload({ ...emptyDraft(), contextWindow: "" })).toEqual({
      error: "Context window must be a whole number of at least 512 tokens",
    });
    expect(draftPayload({ ...emptyDraft(), contextWindow: "100" })).toHaveProperty("error");
    expect(draftPayload({ ...emptyDraft(), contextWindow: "12.5" })).toHaveProperty("error");
    expect(draftPayload({ ...emptyDraft(), name: " " })).toEqual({ error: "Name is required" });
    const ok = draftPayload({ ...emptyDraft(), contextWindow: "32000", apiKey: "" });
    expect(ok).toEqual({ payload: expect.objectContaining({ contextWindow: 32000 }) });
    expect("payload" in ok && "apiKey" in ok.payload).toBe(false); // blank key = keep stored
  });

  it("errorMessage shows zod issues instead of a bare 'invalid body'", () => {
    expect(
      errorMessage(
        { error: "invalid body", issues: [{ path: ["contextWindow"], message: "Too small: expected number to be >=512" }] },
        "Save failed",
      ),
    ).toBe("contextWindow: Too small: expected number to be >=512");
    expect(errorMessage({ error: "Base URL is required" }, "Save failed")).toBe("Base URL is required");
    expect(errorMessage(null, "Save failed")).toBe("Save failed");
  });
});

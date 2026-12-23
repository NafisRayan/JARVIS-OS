// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ContextSection, VoiceSection, DefaultProviderSection, useModelLookup } from "@/components/settings/sections/ModelSections";
import { FeedsSection } from "@/components/settings/sections/FeedsSection";
import { useSettingsForm, type SettingsForm } from "@/components/settings/use-settings-form";

function Harness() {
  const { values, ...rest } = useSettingsForm(true);
  const lookup = useModelLookup();
  if (!values) return null;
  const form = { ...rest, values } as SettingsForm;
  return (
    <>
      <DefaultProviderSection form={form} lookup={lookup} />
      <VoiceSection form={form} />
      <ContextSection form={form} />
      <FeedsSection form={form} />
    </>
  );
}

describe("settings saves", () => {
  let server: Record<string, unknown>;
  let puts: Record<string, unknown>[];
  let ok: boolean;

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    ok = true;
    puts = [];
    server = { apiKey: "", sttApiKey: "", searchApiKey: "", apiKeySet: false, sttApiKeySet: false, searchApiKeySet: false, baseUrl: "", model: "", location: "", embeddingsModel: "", imageMode: "programmatic", ttsVoice: "", rssFeeds: ["https://a.example/rss"] };
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        puts.push(body);
        if (!ok) return { ok: false, status: 500, json: async () => ({}) } as Response;
        for (const [k, v] of Object.entries(body)) {
          if (/ApiKey$|^apiKey$/.test(k)) server[`${k}Set`] = true;
          else server[k] = v;
        }
      }
      return { ok: true, status: 200, json: async () => ({ ...server }) } as Response;
    }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const pause = () => act(() => vi.advanceTimersByTimeAsync(2000));
  const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

  it.each([["API key", "apiKey"], ["Speech-to-text API key", "sttApiKey"]])("%s: a pause while typing never saves half a key", async (label, field) => {
    render(<Harness />);
    const input = (await screen.findByLabelText(label)) as HTMLInputElement;
    type(input, "sk-FIRSTHALF");
    await pause();
    expect(puts).toEqual([]);
    expect(input.value).toBe("sk-FIRSTHALF");
    type(input, "sk-FIRSTHALFSECONDHALF");
    fireEvent.blur(input);
    await waitFor(() => expect(input.value).toBe(""));
    expect(puts).toEqual([{ [field]: "sk-FIRSTHALFSECONDHALF" }]);
    expect(input.placeholder).toContain("saved");
  });

  it("saves a key once on Enter followed by blur, and never saves an empty one", async () => {
    render(<Harness />);
    const input = await screen.findByLabelText("API key");
    fireEvent.blur(input);
    type(input, "sk-1");
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.blur(input);
    await pause();
    expect(puts).toEqual([{ apiKey: "sk-1" }]);
  });

  it("keeps a key that failed to save and retries it", async () => {
    render(<Harness />);
    const input = (await screen.findByLabelText("API key")) as HTMLInputElement;
    ok = false;
    type(input, "sk-1");
    fireEvent.blur(input);
    await pause();
    expect(input.value).toBe("sk-1");
    ok = true;
    fireEvent.blur(input);
    await waitFor(() => expect(input.value).toBe(""));
    expect(puts).toHaveLength(2);
  });

  it("still autosaves ordinary fields, without a half-typed key", async () => {
    render(<Harness />);
    type(await screen.findByLabelText("API key"), "sk-half");
    type(screen.getByLabelText("Location"), "Dhaka");
    await pause();
    expect(puts).toEqual([{ location: "Dhaka" }]);
  });

  it("saves feeds when the field is left, not mid-URL", async () => {
    render(<Harness />);
    const input = (await screen.findByLabelText("Feed URLs")) as HTMLTextAreaElement;
    type(input, "https://a.example/rss\nhttps://b.exa");
    await pause();
    expect(puts).toEqual([]);
    type(input, "https://a.example/rss\n\n https://b.example/rss ");
    fireEvent.blur(input);
    await waitFor(() => expect(puts).toEqual([{ rssFeeds: ["https://a.example/rss", "https://b.example/rss"] }]));
    await waitFor(() => expect(input.value).toBe("https://a.example/rss\nhttps://b.example/rss"));
  });

  it("closing the tab saves waiting edits, but not a half-typed key", async () => {
    render(<Harness />);
    type(await screen.findByLabelText("API key"), "sk-half");
    type(screen.getByLabelText("Location"), "Dhaka");
    type(screen.getByLabelText("Feed URLs"), "https://b.example/rss");
    act(() => void dispatchEvent(new Event("pagehide")));
    await pause();
    expect(puts).toEqual([{ location: "Dhaka", rssFeeds: ["https://b.example/rss"] }]);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => ({ files: [] as string[] }));
vi.mock("node:fs", async (orig) => {
  const existsSync = (path: string) => disk.files.includes(path);
  return { ...(await orig<typeof import("node:fs")>()), existsSync };
});
vi.mock("playwright-core", () => ({
  chromium: {
    launch: async () => {
      throw new Error("browserType.launch: Executable doesn't exist at C:\\ms-playwright\\x.exe\nPlease run: npx playwright install");
    },
  },
}));

import { detectHostChromeExecutable, getOrOpenBrowserPage } from "@/lib/browser-runtime";

const onPlatform = (platform: NodeJS.Platform) => vi.spyOn(process, "platform", "get").mockReturnValue(platform);
afterEach(() => vi.restoreAllMocks());

describe("local browser detection", () => {
  const env = { LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" };

  it.each<[string, NodeJS.Platform, string]>([
    ["Edge in its standard Windows folder", "win32", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"],
    ["Chrome installed for one Windows user", "win32", "C:\\Users\\me\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe"],
    ["Edge on macOS", "darwin", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"],
    ["Edge on Linux", "linux", "/usr/bin/microsoft-edge"],
  ])("finds %s", (_name, platform, path) => {
    onPlatform(platform);
    disk.files = [path];
    expect(detectHostChromeExecutable(env)).toBe(path);
  });

  it("prefers the configured browser", () => {
    onPlatform("win32");
    disk.files = ["C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "D:\\my\\chrome.exe"];
    expect(detectHostChromeExecutable({ ...env, JARVIS_CHROME_PATH: "D:\\my\\chrome.exe" })).toBe("D:\\my\\chrome.exe");
  });

  it("says what to do when there is no browser at all", async () => {
    disk.files = [];
    await expect(getOrOpenBrowserPage(1, "host")).rejects.toThrow(/No local browser found.*JARVIS_CHROME_PATH/);
  });
});

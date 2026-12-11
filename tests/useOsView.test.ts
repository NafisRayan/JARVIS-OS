import { describe, expect, it } from "vitest";
import { parseView } from "@/components/os/hooks/useOsView";

describe("parseView", () => {
  it("reads the hash, accepts legacy names, defaults to tools", () => {
    expect(parseView("#/chat")).toBe("chat");
    expect(parseView("#/data")).toBe("data");
    expect(parseView("#/settings?x=1")).toBe("settings");
    expect(parseView("#/about")).toBe("chat");
    expect(parseView("#/work")).toBe("tools");
    expect(parseView("")).toBe("tools");
    expect(parseView("#/careers")).toBe("tools");
  });
});

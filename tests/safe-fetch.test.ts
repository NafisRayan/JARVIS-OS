import { describe, expect, it, vi } from "vitest";
import { assertPublicUrl, isPrivateAddress, readBodyBytes, safeFetchText } from "@/lib/safe-fetch";
import { safeEqual } from "@/lib/auth";

describe("isPrivateAddress", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"])(
    "blocks %s",
    (ip) => expect(isPrivateAddress(ip)).toBe(true),
  );
  it.each(["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111"])("allows %s", (ip) =>
    expect(isPrivateAddress(ip)).toBe(false),
  );
});

describe("assertPublicUrl", () => {
  it("rejects non-http schemes and internal hosts without DNS", async () => {
    await expect(assertPublicUrl("file:///etc/passwd")).rejects.toThrow(/scheme/);
    await expect(assertPublicUrl("http://localhost:3000/")).rejects.toThrow(/internal/);
    await expect(assertPublicUrl("http://169.254.169.254/latest/meta-data")).rejects.toThrow(/internal/);
    await expect(assertPublicUrl("http://[::1]/")).rejects.toThrow(/internal/);
  });

  it("blocks IPv4-mapped IPv6 in WHATWG hex form (URL canonicalization)", async () => {
    // new URL("http://[::ffff:169.254.169.254]/").hostname === "[::ffff:a9fe:a9fe]" —
    // hex, so dotted string-matching never sees it. Dual-stack dials the IPv4.
    await expect(assertPublicUrl("http://[::ffff:a9fe:a9fe]/")).rejects.toThrow(/internal/); // 169.254.169.254
    await expect(assertPublicUrl("http://[::ffff:7f00:1]/")).rejects.toThrow(/internal/); // 127.0.0.1
    await expect(assertPublicUrl("http://[::ffff:10.1.2.3]/")).rejects.toThrow(/internal/);
  });

  it("blocks the rest of fe80::/10, NAT64, 6to4, Teredo, multicast, ::", async () => {
    await expect(assertPublicUrl("http://[fe90::1]/")).rejects.toThrow(/internal/);
    await expect(assertPublicUrl("http://[febf::1]/")).rejects.toThrow(/internal/);
    await expect(assertPublicUrl("http://[64:ff9b::a9fe:a9fe]/")).rejects.toThrow(/internal/);
    await expect(assertPublicUrl("http://[2002:a9fe:a9fe::]/")).rejects.toThrow(/internal/);
    await expect(assertPublicUrl("http://[2001:0:a9fe:a9fe::]/")).rejects.toThrow(/internal/); // Teredo
    await expect(assertPublicUrl("http://[ff02::1]/")).rejects.toThrow(/internal/);
    await expect(assertPublicUrl("http://[::]/")).rejects.toThrow(/internal/);
  });

  it("accepts public IP literals (v4 and v6)", async () => {
    await expect(assertPublicUrl("https://1.1.1.1/")).resolves.toBeInstanceOf(URL);
    await expect(assertPublicUrl("http://[2606:4700:4700::1111]/")).resolves.toBeInstanceOf(URL);
  });
});

describe("safeFetch redirects", () => {
  it("re-validates each hop and blocks a redirect to an internal host pre-fetch", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL | string) => {
        calls.push(String(input));
        return new Response(null, { status: 302, headers: { location: "http://127.0.0.1:9/secret" } });
      }),
    );
    await expect(safeFetchText("https://93.184.216.34/x")).rejects.toThrow(/internal host/);
    expect(calls).toHaveLength(1); // second hop never fetched
    vi.unstubAllGlobals();
  });

  it("strips Authorization when a redirect crosses origins", async () => {
    let calls = 0;
    let secondInit: RequestInit | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: URL | string, init?: RequestInit) => {
        calls++;
        if (calls === 1) {
          return new Response(null, { status: 302, headers: { location: "https://other.example/x" } });
        }
        secondInit = init;
        return new Response("{}", { status: 200 });
      }),
    );
    const { res } = await safeFetchText("https://93.184.216.34/x", { headers: { authorization: "Bearer sk-SECRET" } });
    expect(res.ok).toBe(true);
    expect(calls).toBe(2);
    expect(new Headers(secondInit?.headers).get("authorization")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("downgrades POST to GET across a 301/302/303", async () => {
    const methods: (string | undefined)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: URL | string, init?: RequestInit) => {
        methods.push(init?.method);
        if (methods.length === 1) {
          return new Response(null, { status: 303, headers: { location: "https://other.example/x" } });
        }
        return new Response("{}", { status: 200 });
      }),
    );
    await safeFetchText("https://93.184.216.34/x", { method: "POST", body: "{}" });
    expect(methods).toEqual(["POST", "GET"]);
    vi.unstubAllGlobals();
  });
});

describe("readBodyBytes", () => {
  function bodyRes(bytes: number[]): Response {
    return new Response(new Uint8Array(bytes), { status: 200 });
  }

  it("throws on over-cap (never returns truncated bytes)", async () => {
    await expect(readBodyBytes(bodyRes([1, 2, 3, 4, 5]), 3)).rejects.toThrow(/limit/);
  });

  it("throws on an empty body", async () => {
    await expect(readBodyBytes(new Response(null, { status: 200 }), 1000)).rejects.toThrow(/no body/);
    await expect(readBodyBytes(new Response(new Uint8Array(0), { status: 200 }), 1000)).rejects.toThrow(/empty/);
  });

  it("returns the full body under the cap", async () => {
    await expect(readBodyBytes(bodyRes([1, 2, 3]), 1000)).resolves.toEqual(Buffer.from([1, 2, 3]));
  });
});

describe("safeEqual", () => {
  it("compares secrets", async () => {
    expect(await safeEqual("abc", "abc")).toBe(true);
    expect(await safeEqual("abc", "abd")).toBe(false);
    expect(await safeEqual("abc", "abcd")).toBe(false);
    expect(await safeEqual(null, "abc")).toBe(false);
    expect(await safeEqual("", "")).toBe(false);
  });
});

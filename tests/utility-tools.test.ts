import { describe, expect, it } from "vitest";
import { calculate, currentDateTime, deviceInfo } from "@/lib/tools/utility";

describe("calculate", () => {
  it("respects precedence and parentheses", () => {
    expect(calculate("2+3*4")).toBe(14);
    expect(calculate("(2+3)*4")).toBe(20);
  });
  it("handles powers, unary minus and functions", () => {
    expect(calculate("2^10")).toBe(1024);
    expect(calculate("-3^2")).toBe(-9);
    expect(calculate("2^3^2")).toBe(512);
    expect(calculate("sqrt(16)")).toBe(4);
    expect(calculate("abs(-2.5) + round(1.4)")).toBe(3.5);
    expect(calculate("10 % 3")).toBe(1);
    expect(calculate("2*pi")).toBeCloseTo(6.283185, 5);
    expect(calculate("1e3 + 1")).toBe(1001);
  });
  it("rejects code and junk", () => {
    expect(() => calculate("process.exit()")).toThrow("Unexpected token");
    expect(() => calculate("2 +")).toThrow("Unexpected token");
    expect(() => calculate("(2")).toThrow("Unexpected token");
    expect(() => calculate("alert(1)")).toThrow("Unexpected token");
  });
});

describe("currentDateTime", () => {
  it("returns iso + named timezone", () => {
    const r = currentDateTime("Asia/Dhaka");
    expect(r.timezone).toBe("Asia/Dhaka");
    expect(new Date(r.iso).getTime()).not.toBeNaN();
  });
  it("falls back to UTC on a bad timezone", () => {
    expect(currentDateTime("Not/AZone").timezone).toBe("UTC");
  });
});

describe("deviceInfo", () => {
  it("contains no secrets", () => {
    const info = deviceInfo({ name: "OpenRouter", model: "m" }, { userAgent: "UA" });
    const json = JSON.stringify(info);
    expect(json).not.toMatch(/apiKey/i);
    expect(info.provider.model).toBe("m");
    expect(info.server.cpus).toBeGreaterThan(0);
  });
});

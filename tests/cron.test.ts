import { describe, expect, it } from "vitest";
import { isDue, nextCronRun, parseCron } from "@/lib/scheduler";

const utc = (iso: string) => new Date(iso);

describe("cron matcher", () => {
  it("parses lists, ranges, steps and rejects garbage", () => {
    expect(parseCron("0 13 * * *")).not.toBeNull();
    expect(parseCron("*/15 9-17 * * 1-5")).not.toBeNull();
    expect(parseCron("0,30 8 * * 1")).not.toBeNull();
    expect(parseCron("61 * * * *")).toBeNull();
    expect(parseCron("* * *")).toBeNull();
    expect(parseCron("not a cron")).toBeNull();
  });

  it("computes next run for a daily task", () => {
    const next = nextCronRun("0 13 * * *", utc("2026-11-03T10:00:00Z"));
    expect(next?.toISOString()).toBe("2026-11-03T13:00:00.000Z");
    const dayAfter = nextCronRun("0 13 * * *", utc("2026-11-03T13:00:00Z"));
    expect(dayAfter?.toISOString()).toBe("2026-11-04T13:00:00.000Z");
  });

  it("computes next run with step and weekday", () => {
    // */15 minutes on Monday only
    const next = nextCronRun("*/15 * * * 1", utc("2026-11-03T10:07:00Z")); // Tue
    expect(next?.getUTCDay()).toBe(1);
    expect(next!.getTime()).toBeGreaterThan(utc("2026-11-03T10:07:00Z").getTime());
  });

  it("isDue fires when a run is scheduled inside the window", () => {
    expect(isDue("0 13 * * *", utc("2026-11-03T12:00:00Z"), utc("2026-11-03T13:05:00Z"))).toBe(true);
    expect(isDue("0 13 * * *", utc("2026-11-03T13:01:00Z"), utc("2026-11-03T14:00:00Z"))).toBe(false);
    // slot missed while window spans it → overdue → due
    expect(isDue("0 13 * * *", utc("2026-11-02T00:00:00Z"), utc("2026-11-03T14:00:00Z"))).toBe(true);
    // window entirely after today's slot → not due
    expect(isDue("0 13 * * *", utc("2026-11-03T14:00:00Z"), utc("2026-11-03T15:00:00Z"))).toBe(false);
  });
});

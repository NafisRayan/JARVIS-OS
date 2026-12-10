"use client";

import { useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";

const CLOCKS = [
  { city: "LONDON, UK", tz: "Europe/London", dim: false },
  { city: "AUCKLAND, NZ", tz: "Pacific/Auckland", dim: true },
] as const;

// Re-render once per minute boundary; the snapshot is the current minute so
// React skips renders inside the same minute.
function subscribe(onChange: () => void) {
  const id = setInterval(onChange, 1000);
  return () => clearInterval(id);
}
const currentMinute = () => Math.floor(Date.now() / 60_000);

function time(tz: string, now: Date) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(now);
}

function gmtOffset(tz: string, now: Date) {
  const local = new Date(now.toLocaleString("en-US", { timeZone: tz }));
  const utc = new Date(now.toLocaleString("en-US", { timeZone: "UTC" }));
  const hrs = Math.round((local.getTime() - utc.getTime()) / 36e5);
  return `GMT${hrs >= 0 ? "+" : ""}${hrs}`;
}

export function Clocks({ className }: { className?: string }) {
  const minute = useSyncExternalStore(subscribe, currentMinute, () => null);
  const now = minute === null ? null : new Date(minute * 60_000);

  return (
    <div className={cn("flex flex-col gap-[3px] font-os-mono text-[13px] tracking-[0.03em]", className)}>
      {CLOCKS.map((c) => (
        <div
          key={c.tz}
          className={cn(
            "grid grid-cols-[17px_auto_64px_auto] items-center gap-x-2.5 whitespace-nowrap tabular-nums",
            c.dim && "text-os-grey",
          )}
        >
          <span aria-hidden className={cn("size-[7px] rounded-full", c.dim ? "bg-os-grey" : "bg-white")} />
          <span>{c.city}</span>
          <time className="font-semibold">
            {now ? time(c.tz, now) : "--:--"}
          </time>
          <span>{now ? gmtOffset(c.tz, now) : ""}</span>
        </div>
      ))}
    </div>
  );
}

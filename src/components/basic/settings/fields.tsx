import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { Dot, Topic, TopicId } from "./sections/api";

/** Shared control styles for the /basic settings skin. Mirrors the role of
 * os/settings/fields.tsx: one place defines the skin's field/button look so
 * every section inherits it — the /basic tokens only (never /os). */
export const inputCls =
  "mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm";
export const labelCls = "block text-xs text-muted";
export const btnGhost = "rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover";
export const btnBrand = "rounded-full grad-brand-deep px-4 py-2 text-xs font-medium text-on-brand hover:opacity-90";

/** Topic status dot: green = healthy, red = needs attention, null = neutral. */
export function StatusDot({ dot }: { dot: Dot }) {
  if (dot === "ok") return <span className="size-1.5 shrink-0 rounded-full bg-success" />;
  if (dot === "warn") return <span className="size-1.5 shrink-0 rounded-full bg-danger" />;
  return null;
}

/** Fixed-width wrapper so rows without a dot keep the same label alignment. */
export function StatusDotSlot({ dot }: { dot: Dot }) {
  return (
    <span className="flex w-2 shrink-0 justify-center">
      <StatusDot dot={dot} />
    </span>
  );
}

/** The topic list, shared by the desktop sidebar and the mobile drawer. */
export function TopicList({ topics, active, onPick }: { topics: Topic[]; active: TopicId; onPick: (id: TopicId) => void }) {
  return (
    <>
      {topics.map((t) => (
        <button
          key={t.id}
          onClick={() => onPick(t.id)}
          aria-current={active === t.id ? "true" : undefined}
          className={cn(
            "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors",
            active === t.id ? "bg-surface-hover text-foreground" : "text-muted hover:bg-surface-hover hover:text-foreground",
          )}
        >
          <StatusDotSlot dot={t.dot} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm">{t.label}</span>
            <span className="block truncate text-xs text-muted">{t.sub}</span>
          </span>
          <span aria-hidden className="text-xs text-muted">
            ▸
          </span>
        </button>
      ))}
    </>
  );
}

/** Card wrapper matching os/settings Card's role, in /basic skin. */
export function Pane({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("max-w-2xl space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-6", className)}>{children}</div>;
}

import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { Dot } from "./sections/api";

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

/** The topic list, shared by the desktop sidebar and the mobile drawer.
 * Generic so the data view reuses the exact same chrome with its own ids. */
export function TopicList<T extends { id: string; label: string; sub: string; dot?: Dot }>({
  topics,
  active,
  onPick,
}: {
  topics: T[];
  active: T["id"];
  onPick: (id: T["id"]) => void;
}) {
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
          <StatusDotSlot dot={t.dot ?? null} />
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

/* ---- Field primitives mirroring os/settings/fields.tsx exports 1:1, in the
 * /basic skin — shared by settings sections and the data view. ---- */

const control =
  "w-full rounded-xl border border-border bg-input px-3 py-2 text-base text-foreground outline-none focus:border-foreground disabled:opacity-40 md:text-sm";

/** Titled card used by the data view (settings uses Pane). */
export function Card({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-2xl border border-border bg-surface p-4 sm:p-6", className)}>
      <h2 className="mb-5 text-lg font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="mt-4 block first-of-type:mt-0">
      <span className="mb-1 block text-xs text-muted">{label}</span>
      {children}
    </label>
  );
}

export function TextInput({ className, ...props }: ComponentProps<"input">) {
  return <input autoComplete="off" {...props} className={cn(control, className)} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select {...props} className={cn(control, "[&_option]:bg-surface", className)} />;
}

export function Check({ label, ...props }: { label: string } & Omit<ComponentProps<"input">, "type">) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
      <input type="checkbox" {...props} className="size-4 accent-accent-deep" />
      {label}
    </label>
  );
}

export function Radio({ label, ...props }: { label: string } & Omit<ComponentProps<"input">, "type">) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
      <input type="radio" {...props} className="mt-0.5 size-4 shrink-0 accent-accent-deep" />
      {label}
    </label>
  );
}

export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea autoComplete="off" {...props} className={cn(control, "resize-y", className)} />;
}

/** Small explanatory copy under a card title. */
export function Hint({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-sm leading-relaxed text-muted", className)}>{children}</p>;
}

/** Inline per-section status / error line (announced politely). */
export function Status({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="status" className="mt-4 text-xs break-words text-muted">
      {children}
    </p>
  );
}

const pillBase =
  "inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-40";

/** Pill button: "primary" = brand gradient, "secondary" = hairline outline. */
export function Pill({
  variant = "secondary",
  className,
  type = "button",
  ...props
}: { variant?: "primary" | "secondary" } & ComponentProps<"button">) {
  return (
    <button
      type={type}
      {...props}
      className={cn(
        pillBase,
        variant === "primary"
          ? "grad-brand-deep text-on-brand enabled:hover:opacity-90"
          : "border border-border text-foreground enabled:hover:bg-surface-hover",
        className,
      )}
    />
  );
}

/** Icon-only round button; `label` becomes the aria-label. */
export function IconPill({ label, className, type = "button", ...props }: { label: string } & ComponentProps<"button">) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      {...props}
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-border text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
        className,
      )}
    />
  );
}

/** Scrollable bordered list container used for long lists inside a card. */
export function List({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <ul className={cn("mt-4 flex max-h-[360px] flex-col overflow-y-auto rounded-xl border border-border", className)}>
      {children}
    </ul>
  );
}

/** Uppercase sub-heading inside a card. */
export function SubLabel({ children }: { children: ReactNode }) {
  return <span className="mt-5 mb-2 block text-xs font-medium text-muted">{children}</span>;
}

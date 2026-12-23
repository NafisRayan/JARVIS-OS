"use client";

import type { ComponentProps, ReactNode } from "react";
import { RotateCw } from "lucide-react";
import { cn } from "@/lib/cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Flash, ListState } from "@/lib/data-api";

const pillBase =
  "inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50";

/** Brand-gradient primary pill (submit / main action) — /basic skin. */
export function PrimaryButton({ className, type = "button", ...props }: ComponentProps<"button">) {
  return (
    <Button
      variant="bare"
      size="none"
      type={type}
      {...props}
      className={cn(pillBase, "grad-brand-deep text-on-brand enabled:hover:opacity-90", className)}
    />
  );
}

/** Outline pill (secondary action). */
export function GhostButton({ className, type = "button", ...props }: ComponentProps<"button">) {
  return (
    <Button
      variant="bare"
      size="none"
      type={type}
      {...props}
      className={cn(pillBase, "border border-border text-foreground enabled:hover:bg-surface-hover", className)}
    />
  );
}

/** Outline pill rendered as a link (downloads, navigation). */
export function GhostLink({ className, children, ...props }: ComponentProps<"a">) {
  return (
    <Button asChild variant="bare" size="none" className={cn(pillBase, "border border-border text-foreground hover:bg-surface-hover", className)}>
      <a {...props}>{children}</a>
    </Button>
  );
}

/** Round icon-only button; `label` becomes the accessible name. */
export function IconButton({
  label,
  className,
  children,
  ...props
}: { label: string } & Omit<ComponentProps<"button">, "type" | "aria-label">) {
  return (
    <Button
      variant="bare"
      size="none"
      type="button"
      aria-label={label}
      data-tip={label}
      {...props}
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-40",
        className,
      )}
    >
      {children}
    </Button>
  );
}

/** Error pill, same look as the chat transcript's notices. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium break-words text-foreground">
      {children}
    </p>
  );
}

export function Tag({ children }: { children: ReactNode }) {
  return (
    <Badge variant="secondary" className="border-0 px-2.5 text-muted">
      {children}
    </Badge>
  );
}

/** Meta line under an item (dates, sources). */
export function Meta({ children }: { children: ReactNode }) {
  return <p className="mt-1 text-xs break-words text-muted">{children}</p>;
}

export function Description({ children }: { children: ReactNode }) {
  return <p className="-mt-2 mb-4 text-sm leading-relaxed text-muted">{children}</p>;
}

/** Result of the last action in a section: status text (with optional UNDO)
 * or an error pill. */
export function FlashLine({ flash }: { flash: Flash }) {
  if (!flash) return null;
  if (flash.tone === "error") {
    return (
      <div className="mt-4">
        <Notice>{flash.text}</Notice>
      </div>
    );
  }
  return (
    <p role="status" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs break-words text-muted">
      <span>{flash.text}</span>
      {flash.undo && (
        <Button
          variant="bare"
          size="none"
          onClick={flash.undo}
          className="rounded-full border border-border px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover"
        >
          UNDO
        </Button>
      )}
    </p>
  );
}

/** Divider + spacing above a section's add form. */
export const formClass = "mt-5 border-t border-border pt-5";

/** Scrollable item list inside a card. */
export const listClass = "-mx-1 max-h-[360px] overflow-y-auto px-1";

export const rowClass = "flex items-start gap-2 border-b border-border py-2 last:border-b-0";

/** Loading / error / empty states around a section's list. */
export function ListBody<T>({
  state,
  loading,
  retry,
  noun,
  empty,
  children,
}: {
  state: ListState<T>;
  loading: boolean;
  retry: () => void;
  noun: string;
  empty: ReactNode;
  children: (items: T[]) => ReactNode;
}) {
  if (state.status === "error") {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Notice>Failed to load {noun} — your session may have expired.</Notice>
        <GhostButton onClick={retry}>
          <RotateCw aria-hidden className="size-3.5" /> Retry
        </GhostButton>
      </div>
    );
  }
  if (state.status === "idle") {
    return (
      <p role="status" className="text-xs text-muted">
        {loading ? `Loading ${noun}…` : ""}
      </p>
    );
  }
  if (state.items.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return <ul className={listClass}>{children(state.items)}</ul>;
}

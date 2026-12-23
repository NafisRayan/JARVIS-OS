import type { ChangeEvent, ComponentProps, ComponentType, ReactNode } from "react";
import { useEffect } from "react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Card as UiCard } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SelectMenu } from "@/components/chat/parity/ui";
import type { Dot } from "./sections/api";

/** Shared control styles for the /basic settings skin. Mirrors the role of
 * os/settings/fields.tsx: one place defines the skin's field/button look so
 * every section inherits it — the /basic tokens only (never /os). */
export const inputCls =
  "mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm";
export const labelCls = "block text-xs text-muted";
export const btnGhost = "rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover";
export const btnBrand = "rounded-full grad-brand-deep px-4 py-2 text-xs font-medium text-on-brand hover:opacity-90";
/** Inline text field in a flex row (name / cron / repo inputs). */
export const inlineInputCls =
  "w-full min-w-0 flex-1 rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm";
const areaCls = "w-full rounded-xl border border-border bg-input px-3 py-2 text-base outline-none focus:border-foreground md:text-sm";

/** Plain label: the shared Label primitive minus its stock weight / select
 * behavior, so the skin's own text classes decide how it looks. */
export function FieldLabel({ className, ...props }: ComponentProps<typeof Label>) {
  return <Label {...props} className={cn("font-normal text-[length:inherit] leading-[inherit] select-auto", className)} />;
}

/** Stacked settings label (caption + control) — the labelCls look. */
export function StackLabel({ className, ...props }: ComponentProps<typeof Label>) {
  return <FieldLabel {...props} className={cn(labelCls, className)} />;
}

/** Settings text field with the standard label-stacked look (inputCls). */
export function FieldInput({ className, ...props }: ComponentProps<typeof Input>) {
  return <Input variant="bare" {...props} className={cn(inputCls, className)} />;
}

/** Text field that shares a row with other controls (flex-1). */
export function InlineInput({ className, ...props }: ComponentProps<typeof Input>) {
  return <Input variant="bare" {...props} className={cn(inlineInputCls, className)} />;
}

/** Multi-line counterpart of InlineInput. */
export function FieldArea({ className, ...props }: ComponentProps<typeof Textarea>) {
  return <Textarea variant="bare" {...props} className={cn(areaCls, className)} />;
}

/** Small outline pill button (btnGhost look). */
export function GhostBtn({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button variant="bare" size="none" {...props} className={cn(btnGhost, className)} />;
}

/** Small brand-gradient pill button (btnBrand look). */
export function BrandBtn({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button variant="bare" size="none" {...props} className={cn(btnBrand, className)} />;
}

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
        <Button
          key={t.id}
          variant="bare"
          size="none"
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
        </Button>
      ))}
    </>
  );
}

/** Mobile topic drawer shared by the settings and data views. Escape closes
 * it; `inert` keeps the offscreen drawer out of the a11y tree so its buttons
 * can't take focus while hidden. Desktop uses the sticky sidebar instead. */
export function TopicsDrawer<T extends { id: string; label: string; sub: string; dot?: Dot }>({
  open,
  onClose,
  label,
  topics,
  active,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  /** Accessible name for the nav landmark, e.g. "Settings topics". */
  label: string;
  topics: T[];
  active: T["id"];
  onPick: (id: T["id"]) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={onClose} />}
      <nav
        aria-label={label}
        inert={!open}
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-72 max-w-[88vw] flex-col bg-background p-3 transition-transform lg:hidden",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <p className="mb-2 px-3 text-sm font-medium text-muted">Topics</p>
        <TopicList topics={topics} active={active} onPick={onPick} />
      </nav>
    </>
  );
}

/** Card wrapper matching os/settings Card's role, in /basic skin. */
export function Pane({ children, className }: { children: ReactNode; className?: string }) {
  return <UiCard className={cn("block max-w-2xl space-y-4 rounded-2xl border border-border bg-surface p-4 text-inherit sm:p-6", className)}>{children}</UiCard>;
}

/* ---- Field primitives mirroring os/settings/fields.tsx exports 1:1, in the
 * /basic skin — shared by settings sections and the data view. ---- */

const control =
  "w-full rounded-xl border border-border bg-input px-3 py-2 text-base text-foreground outline-none focus:border-foreground disabled:opacity-40 md:text-sm";

/** Titled card used by the data view (settings uses Pane). */
export function Card({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <UiCard className={cn("block min-w-0 rounded-2xl border border-border bg-surface p-4 text-inherit sm:p-6", className)}>
      <h2 className="mb-5 text-lg font-semibold text-foreground">{title}</h2>
      {children}
    </UiCard>
  );
}

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <FieldLabel className={cn("mt-4 block first-of-type:mt-0", className)}>
      <span className="mb-1 block text-xs text-muted">{label}</span>
      {children}
    </FieldLabel>
  );
}

export function TextInput({ className, ...props }: ComponentProps<"input">) {
  return <Input variant="bare" autoComplete="off" {...props} className={cn(control, className)} />;
}

/** Custom listbox select (shared SelectMenu core) — keeps the native event
 * API (onChange with e.target.value) so kit consumers stay untouched. */
export function Select({ className, children, ...props }: ComponentProps<"select">) {
  const { onChange, value, disabled, id } = props;
  return (
    <SelectMenu
      value={value === undefined ? "" : String(value)}
      disabled={disabled}
      aria-label={id}
      onChange={(v) => onChange?.({ target: { value: v } } as unknown as React.ChangeEvent<HTMLSelectElement>)}
      className={cn(control, "flex items-center gap-2 text-left", className)}
      menuClassName="min-w-[200px] rounded-xl border border-border bg-surface py-1.5 text-sm text-foreground shadow-xl [&_[data-highlighted]]:bg-foreground/10"
    >
      {children}
    </SelectMenu>
  );
}

/** Checkbox primitive behind the native input API (onChange reads
 * e.target.checked), so kit consumers stay shared with the /os skin. */
export function Check({
  label,
  className,
  checked,
  defaultChecked,
  disabled,
  id,
  name,
  required,
  onChange,
  "aria-label": ariaLabel,
}: { label: string } & Omit<ComponentProps<"input">, "type">) {
  return (
    <FieldLabel className={cn("flex cursor-pointer items-center gap-2 text-sm text-foreground", className)}>
      <Checkbox
        id={id}
        name={name}
        required={required}
        disabled={disabled}
        aria-label={ariaLabel}
        checked={checked}
        defaultChecked={defaultChecked}
        onCheckedChange={(v) => onChange?.({ target: { checked: v === true } } as unknown as ChangeEvent<HTMLInputElement>)}
      />
      {label}
    </FieldLabel>
  );
}

export function Radio({ label, className, ...props }: { label: string } & Omit<ComponentProps<"input">, "type">) {
  return (
    <FieldLabel className={cn("flex cursor-pointer items-start gap-2 text-sm text-foreground", className)}>
      <Input variant="bare" type="radio" {...props} className="mt-0.5 size-4 shrink-0 accent-accent-deep" />
      {label}
    </FieldLabel>
  );
}

export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
  return <Textarea variant="bare" autoComplete="off" {...props} className={cn(control, "resize-y", className)} />;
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
    <Button
      variant="bare"
      size="none"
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
    <Button
      variant="bare"
      size="none"
      type={type}
      aria-label={label}
      data-tip={label}
      {...props}
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-border text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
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

/** Capsule segmented tab switcher matching Basic UI surface chrome. */
export function SegmentedTabs<T extends string>({
  items,
  active,
  onSelect,
  className,
}: {
  items: readonly { id: T; label: string; icon?: ComponentType<{ className?: string }> }[];
  active: T;
  onSelect: (id: T) => void;
  className?: string;
}) {
  return (
    <div role="tablist" className={cn("inline-flex items-center gap-1 rounded-full border border-border bg-background p-1", className)}>
      {items.map(({ id, label, icon: Icon }) => {
        const isActive = id === active;
        return (
          <Button
            key={id}
            variant="bare"
            size="none"
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(id)}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium whitespace-nowrap transition-colors",
              isActive ? "grad-brand-deep text-on-brand" : "text-muted hover:text-foreground",
            )}
          >
            {Icon && <Icon className="h-3.5 w-3.5" aria-hidden />}
            {label}
          </Button>
        );
      })}
    </div>
  );
}

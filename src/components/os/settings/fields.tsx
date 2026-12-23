import type { ComponentProps, ComponentType, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BareLabel } from "../BareLabel";
import { Textarea } from "@/components/ui/textarea";
import { SelectMenu } from "@/components/chat/parity/ui";

const control =
  "w-full rounded-[10px] border border-os-hairline bg-os-field px-4 py-[13px] text-base text-os-bright outline-none transition-colors duration-250 ease-os focus:border-os-bright disabled:cursor-auto disabled:opacity-40 sm:text-[15px]";

/** Select trigger variant: bright border only for keyboard focus — a mouse
 * click-select returns focus to the closed trigger and must not leave the
 * focus:border-os-bright ring stuck on it. */
const selectControl =
  "w-full rounded-[10px] border border-os-hairline bg-os-field px-4 py-[13px] text-base text-os-bright outline-none transition-colors duration-250 ease-os focus-visible:border-os-bright disabled:opacity-40 sm:text-[15px]";

export function Card({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-2xl border border-os-hairline bg-os-panel p-5 sm:p-[34px]", className)}>
      <h2 className="mb-6 text-[22px] font-medium tracking-[-0.02em]">{title}</h2>
      {children}
    </section>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <BareLabel className="mt-[22px] block first-of-type:mt-0">
      <span className="mb-2 block font-os-mono text-[11px] tracking-[0.05em] text-os-soft">{label}</span>
      {children}
    </BareLabel>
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
      className={cn(selectControl, "flex items-center gap-2 text-left", className)}
      menuClassName="min-w-[200px] rounded-[12px] border border-os-hairline bg-os-panel py-1.5 text-[15px] text-os-bright shadow-2xl shadow-black/50 [&_[data-highlighted]]:bg-os-bright/10"
    >
      {children}
    </SelectMenu>
  );
}

export function Check({ label, ...props }: { label: string } & Omit<ComponentProps<"input">, "type">) {
  return (
    <BareLabel className="flex cursor-pointer items-center gap-[9px] text-[15px] font-medium">
      <Input variant="bare" type="checkbox" {...props} className="size-4 accent-white" />
      {label}
    </BareLabel>
  );
}

export function Radio({ label, ...props }: { label: string } & Omit<ComponentProps<"input">, "type">) {
  return (
    <BareLabel className="flex cursor-pointer items-start gap-[9px] text-[15px] font-medium">
      <Input variant="bare" type="radio" {...props} className="mt-1 size-4 shrink-0 accent-white" />
      {label}
    </BareLabel>
  );
}

export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
  return <Textarea variant="bare" autoComplete="off" {...props} className={cn(control, "resize-y", className)} />;
}

/** Small grey explanatory copy under a card title. */
export function Hint({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-[14px] leading-relaxed text-os-grey-2", className)}>{children}</p>;
}

/** Inline per-section status / error line (announced politely). */
export function Status({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="status" className="mt-4 font-os-mono text-[11px] tracking-[0.05em] break-words text-os-soft">
      {children}
    </p>
  );
}

const pillBase =
  "inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 font-os-mono text-[11px] tracking-[0.06em] transition-[background-color,border-color,color,scale] duration-250 ease-os disabled:pointer-events-none disabled:opacity-40";

/** Pill button: "primary" = white pill with ink text, "secondary" = hairline outline. */
export function Pill({
  variant = "secondary",
  className,
  ...props
}: { variant?: "primary" | "secondary" } & Omit<ComponentProps<typeof Button>, "variant" | "size" | "asChild">) {
  return (
    <Button
      variant="bare"
      size="none"
      {...props}
      className={cn(
        pillBase,
        variant === "primary"
          ? "bg-os-bright font-semibold text-os-ink hover:scale-[1.04]"
          : "border border-os-hairline text-os-soft hover:border-os-bright hover:text-os-bright",
        className,
      )}
    />
  );
}

/** Icon-only round button; `label` becomes the aria-label. */
export function IconPill({ label, className, ...props }: { label: string } & Omit<ComponentProps<typeof Button>, "variant" | "size" | "asChild">) {
  return (
    <Button
      variant="bare"
      size="none"
      aria-label={label}
      data-tip={label}
      {...props}
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-os-hairline text-os-soft transition-colors duration-250 ease-os hover:border-os-bright hover:text-os-bright disabled:pointer-events-none disabled:opacity-40",
        className,
      )}
    />
  );
}

/** Scrollable bordered list container used for long lists inside a card. */
export function List({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <ul className={cn("mt-5 flex max-h-[360px] flex-col overflow-y-auto rounded-[10px] border border-os-hairline os-scrollbar", className)}>
      {children}
    </ul>
  );
}

/** Mono uppercase sub-heading inside a card. */
export function SubLabel({ children }: { children: ReactNode }) {
  return <span className="mt-6 mb-2 block font-os-mono text-[11px] tracking-[0.05em] text-os-soft">{children}</span>;
}

/** Capsule segmented tab switcher matching OS pill chrome. */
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
    <div role="tablist" className={cn("inline-flex items-center gap-1 rounded-full bg-os-pill p-1", className)}>
      {items.map(({ id, label, icon: Icon }) => {
        const isActive = id === active;
        return (
          <Button
            key={id}
            variant="bare"
            size="none"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(id)}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 font-os-mono text-[11px] tracking-[0.06em] whitespace-nowrap transition-colors duration-250 ease-os",
              isActive ? "bg-os-bright font-semibold text-os-ink" : "text-os-soft hover:text-os-bright",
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

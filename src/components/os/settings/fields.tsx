import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

const control =
  "w-full rounded-[10px] border border-os-hairline bg-os-field px-4 py-[13px] text-base text-os-bright outline-none transition-colors duration-250 ease-os focus:border-os-bright disabled:opacity-40 sm:text-[15px]";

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
    <label className="mt-[22px] block first-of-type:mt-0">
      <span className="mb-2 block font-os-mono text-[11px] tracking-[0.05em] text-os-soft">{label}</span>
      {children}
    </label>
  );
}

export function TextInput({ className, ...props }: ComponentProps<"input">) {
  return <input autoComplete="off" {...props} className={cn(control, className)} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select {...props} className={cn(control, "[&_option]:bg-os-panel", className)} />;
}

export function Check({ label, ...props }: { label: string } & Omit<ComponentProps<"input">, "type">) {
  return (
    <label className="flex cursor-pointer items-center gap-[9px] text-[15px] font-medium">
      <input type="checkbox" {...props} className="size-4 accent-white" />
      {label}
    </label>
  );
}

export function Radio({ label, ...props }: { label: string } & Omit<ComponentProps<"input">, "type">) {
  return (
    <label className="flex cursor-pointer items-start gap-[9px] text-[15px] font-medium">
      <input type="radio" {...props} className="mt-1 size-4 shrink-0 accent-white" />
      {label}
    </label>
  );
}

export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea autoComplete="off" {...props} className={cn(control, "resize-y", className)} />;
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
          ? "bg-os-bright font-semibold text-os-ink hover:scale-[1.04]"
          : "border border-os-hairline text-os-soft hover:border-os-bright hover:text-os-bright",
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

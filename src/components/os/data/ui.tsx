import type { ComponentProps, ReactNode } from "react";
import { RotateCw } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Flash, ListState } from "@/lib/data-api";

const pillBase =
  "inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-full px-5 font-os-mono text-[11px] tracking-[0.06em] whitespace-nowrap transition-[transform,background-color,border-color,color] duration-250 ease-os disabled:pointer-events-auto disabled:cursor-not-allowed disabled:opacity-50";

/** White primary pill (submit / main action). */
export function PrimaryButton({ className, ...props }: Omit<ComponentProps<typeof Button>, "variant" | "size" | "asChild">) {
  return (
    <Button
      variant="bare"
      size="none"
      {...props}
      className={cn(pillBase, "bg-os-bright font-semibold text-os-ink enabled:hover:scale-105", className)}
    />
  );
}

/** Hairline outline pill (secondary action). */
export function GhostButton({ className, ...props }: Omit<ComponentProps<typeof Button>, "variant" | "size" | "asChild">) {
  return (
    <Button
      variant="bare"
      size="none"
      {...props}
      className={cn(pillBase, "border border-os-hairline text-os-soft enabled:hover:border-os-bright enabled:hover:text-os-bright", className)}
    />
  );
}

export const ghostLinkClass = cn(pillBase, "border border-os-hairline text-os-soft hover:border-os-bright hover:text-os-bright");

/** Round icon-only button; `label` becomes the accessible name. */
export function IconButton({
  label,
  className,
  children,
  ...props
}: { label: string } & Omit<Omit<ComponentProps<typeof Button>, "variant" | "size" | "asChild">, "type" | "aria-label">) {
  return (
    <Button
      variant="bare"
      size="none"
      aria-label={label}
      data-tip={label}
      {...props}
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full text-os-grey-2 transition-colors duration-250 ease-os hover:bg-os-bright/[0.08] hover:text-os-bright disabled:pointer-events-auto disabled:opacity-40",
        className,
      )}
    >
      {children}
    </Button>
  );
}

/** Multi-line twin of fields.tsx `TextInput`. */
export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <Textarea
      variant="bare"
      {...props}
      className={cn(
        "block w-full resize-y rounded-[10px] border border-os-hairline bg-os-field px-4 py-[13px] text-base text-os-bright outline-none transition-colors duration-250 ease-os focus:border-os-bright disabled:cursor-auto disabled:opacity-40 sm:text-[15px]",
        className,
      )}
    />
  );
}

/** Error pill, same look as the chat transcript's notices. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-[20px] bg-os-tag px-[18px] py-2.5 font-os-mono text-[11px] break-words text-os-soft">
      {children}
    </p>
  );
}

export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-os-tag px-2.5 pt-1 pb-[5px] font-os-mono text-[10px] tracking-[0.05em] whitespace-nowrap text-os-soft">
      {children}
    </span>
  );
}

/** Mono meta line under an item (dates, sources). */
export function Meta({ children }: { children: ReactNode }) {
  return <p className="mt-1 font-os-mono text-[11px] tracking-[0.04em] break-words text-os-grey-2">{children}</p>;
}

export function Description({ children }: { children: ReactNode }) {
  return <p className="-mt-3 mb-5 text-sm leading-relaxed text-os-grey-2">{children}</p>;
}

/** Result of the last action in a section: status text (with optional UNDO)
 * or an error pill. */
export function FlashLine({ flash }: { flash: Flash }) {
  if (!flash) return null;
  if (flash.tone === "error") {
    return (
      <div className="mt-4">
        <Notice>{flash.text.toUpperCase()}</Notice>
      </div>
    );
  }
  return (
    <p role="status" className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-os-mono text-[11px] tracking-[0.05em] break-words text-os-soft">
      <span>{flash.text.toUpperCase()}</span>
      {flash.undo && (
        <Button
          variant="bare"
          size="none"
          onClick={flash.undo}
          className="rounded-full border border-os-hairline px-3 py-1 tracking-[0.08em] text-os-soft transition-colors duration-250 ease-os hover:border-os-bright hover:text-os-bright"
        >
          UNDO
        </Button>
      )}
    </p>
  );
}

/** Divider + spacing above a section's add form. */
export const formClass = "mt-5 border-t border-os-hairline pt-5";

/** Scrollable item list inside a card. */
export const listClass = "-mx-1 max-h-[360px] overflow-y-auto px-1 os-scrollbar";

export const rowClass = "flex items-start gap-2 border-b border-os-bright/[0.08] py-2 last:border-b-0";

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
        <Notice>FAILED TO LOAD {noun.toUpperCase()} — YOUR SESSION MAY HAVE EXPIRED.</Notice>
        <GhostButton onClick={retry}>
          <RotateCw aria-hidden className="size-3.5" /> RETRY
        </GhostButton>
      </div>
    );
  }
  if (state.status === "idle") {
    return (
      <p role="status" className="font-os-mono text-[11px] tracking-[0.05em] text-os-grey-2">
        {loading ? `LOADING ${noun.toUpperCase()}…` : ""}
      </p>
    );
  }
  if (state.items.length === 0) return <p className="text-sm text-os-grey-2">{empty}</p>;
  return <ul className={listClass}>{children(state.items)}</ul>;
}

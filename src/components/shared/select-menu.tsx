"use client";

import { Children, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCloseOnLeave } from "@/hooks/useCloseOnLeave";
import { cn } from "@/lib/cn";

/* One-line select: shadcn Select with <Option> children and value/onChange. */

type SelectOption = { value: string; label: string; disabled?: boolean };

/** Option element — accepted for native-select API compatibility. */
export function Option(props: ComponentProps<"option">): null {
  void props;
  return null;
}

function optionsFromChildren(children: ReactNode): { options: SelectOption[]; labels: Map<string, ReactNode> } {
  const options: SelectOption[] = [];
  const labels = new Map<string, ReactNode>();
  // toArray flattens `<Option/>` next to `{items.map(...)}`.
  for (const child of Children.toArray(children)) {
    if (!child || typeof child !== "object" || !("props" in child)) continue;
    const el = child as { props: { value?: unknown; children?: ReactNode; disabled?: boolean } };
    if (el.props?.value === undefined) continue;
    const value = String(el.props.value);
    const label = el.props.children;
    options.push({
      value,
      label: typeof label === "string" || typeof label === "number" ? String(label) : value,
      disabled: el.props.disabled,
    });
    labels.set(value, label);
  }
  return { options, labels };
}

/* Radix reserves "" for "no value", but callers use it for entries such as
 * "Default". Map it to a sentinel. */
const EMPTY = "__empty__";
const toRadix = (v: string) => (v === "" ? EMPTY : v);
const fromRadix = (v: string) => (v === EMPTY ? "" : v);

export function SelectMenu({
  value,
  onChange,
  disabled,
  id,
  size,
  "aria-label": ariaLabel,
  className,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  id?: string;
  size?: ComponentProps<typeof SelectTrigger>["size"];
  "aria-label"?: string;
  /** Layout only (width, flex); the look is the stock SelectTrigger. */
  className?: string;
  children: ReactNode;
}) {
  const { options, labels } = useMemo(() => optionsFromChildren(children), [children]);
  const selected = options.find((o) => o.value === value) ?? options[0];
  const [open, setOpen] = useState(false);
  useCloseOnLeave(open, () => setOpen(false));
  return (
    <Select
      open={open}
      onOpenChange={setOpen}
      value={toRadix(value)}
      onValueChange={(v) => {
        const next = fromRadix(v);
        if (next !== value) onChange(next);
      }}
      disabled={disabled || options.length === 0}
    >
      <SelectTrigger
        id={id}
        size={size}
        aria-label={ariaLabel}
        // Radix changes the value when you type a letter on the closed trigger.
        // Some of these pick what an agent may do, so it takes opening the list.
        onKeyDown={(e) => {
          if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();
        }}
        className={cn("max-w-full", className)}
      >
        <SelectValue>{selected ? (labels.get(selected.value) ?? selected.label) : "—"}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={toRadix(o.value)} disabled={o.disabled}>
            {labels.get(o.value) ?? o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

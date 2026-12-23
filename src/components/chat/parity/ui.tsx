"use client";

import {
  createContext,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/* Shared select / confirm / file-pick adapters for both UI skins, built on the
 * shadcn/ui primitives (Radix Select, AlertDialog). The public API mirrors the
 * native controls — value, onChange(value), <option> children — so call sites
 * keep their shape while the look comes from the skin via className. */

export type SelectOption = { value: string; label: string; disabled?: boolean };

/** Option element — accepted for native-select API compatibility. */
export function Option(props: ComponentProps<"option">): null {
  void props;
  return null;
}

function optionsFromChildren(children: ReactNode): { options: SelectOption[]; labels: Map<string, ReactNode> } {
  const options: SelectOption[] = [];
  const labels = new Map<string, ReactNode>();
  for (const child of Array.isArray(children) ? children : [children]) {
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

export function SelectMenu({
  value,
  onChange,
  disabled,
  "aria-label": ariaLabel,
  className,
  menuClassName,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  "aria-label"?: string;
  /** Skin theme for the trigger button. */
  className?: string;
  /** Skin theme for the popover panel. */
  menuClassName?: string;
  children: ReactNode;
}) {
  const { options, labels } = useMemo(() => optionsFromChildren(children), [children]);
  return (
    <SelectMenuCore
      value={value}
      onChange={onChange}
      disabled={disabled}
      ariaLabel={ariaLabel}
      className={className}
      menuClassName={menuClassName}
      options={options}
      renderLabel={(v) => labels.get(v) ?? v}
    />
  );
}

/* Radix forbids an empty-string item value (it means "clear"), but native
 * selects use "" for placeholders like "Pick…". Map it to a sentinel. */
const EMPTY = "__empty__";
const toRadix = (v: string) => (v === "" ? EMPTY : v);
const fromRadix = (v: string) => (v === EMPTY ? "" : v);

export function SelectMenuCore({
  value,
  onChange,
  disabled,
  ariaLabel,
  className,
  menuClassName,
  options,
  renderLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  menuClassName?: string;
  options: SelectOption[];
  renderLabel: (value: string) => ReactNode;
}) {
  const selected = options.find((o) => o.value === value) ?? options[0];
  return (
    <Select
      value={toRadix(value)}
      onValueChange={(v) => {
        const next = fromRadix(v);
        if (next !== value) onChange(next);
      }}
      disabled={disabled || options.length === 0}
    >
      <SelectTrigger variant="bare" aria-label={ariaLabel} className={className}>
        <SelectValue>{selected ? renderLabel(selected.value) : "—"}</SelectValue>
      </SelectTrigger>
      <SelectContent
        variant="bare"
        aria-label={ariaLabel}
        className={`min-w-[176px] max-w-[min(320px,calc(100vw-16px))] ${menuClassName ?? ""}`}
      >
        {options.map((o) => (
          <SelectItem
            key={o.value}
            variant="bare"
            value={toRadix(o.value)}
            disabled={o.disabled}
            className="px-3 py-2 text-left"
          >
            {renderLabel(o.value)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/* ── Confirm ─────────────────────────────────────────────────────────────
 * Replaces window.confirm: promise-based, skin-themed alert dialog. */

export type ConfirmOptions = {
  title: string;
  body?: string;
  confirmLabel?: string;
  danger?: boolean;
  /** When set, the dialog shows a text input and resolves with its string
   * (null on cancel) instead of a boolean — replaces window.prompt. */
  input?: { label?: string; initial?: string; placeholder?: string };
};

const ConfirmCtx = createContext<((opts: ConfirmOptions) => Promise<string | boolean | null>) | null>(null);

export function ConfirmProvider({
  children,
  panelClassName,
  confirmClassName,
}: {
  children: ReactNode;
  /** Skin theme for the dialog panel. */
  panelClassName: string;
  /** Skin theme for the destructive confirm button; non-danger uses `brand`. */
  confirmClassName: string;
}) {
  const [state, setState] = useState<{ opts: ConfirmOptions; resolve: (v: string | boolean | null) => void } | null>(null);
  const [inputValue, setInputValue] = useState("");
  const confirmRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Resolve outside the setState updater: updaters must be pure (StrictMode
  // double-invokes them in dev, which would double-resolve the promise).
  const close = useCallback((v: string | boolean | null) => {
    setState((s) => {
      if (s) queueMicrotask(() => s.resolve(v));
      return null;
    });
  }, []);
  const confirm = useCallback((opts: ConfirmOptions) => {
    if (opts.input) setInputValue(opts.input.initial ?? "");
    return new Promise<string | boolean | null>((resolve) => setState({ opts, resolve }));
  }, []);
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <AlertDialog open={state !== null} onOpenChange={(o) => !o && close(null)}>
        {state && (
          <AlertDialogContent
            aria-label={state.opts.title}
            // Backdrop cancels with null, matching the Cancel button — one
            // consistent "cancelled" value for every dismiss path.
            onOverlayPointerDown={() => close(null)}
            // Radix focuses Cancel first; keep the original contract: the
            // confirm button (or the text input) takes initial focus.
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              (state.opts.input ? inputRef.current : confirmRef.current)?.focus();
            }}
            className={panelClassName}
          >
            <AlertDialogTitle className="text-[15px] font-semibold">{state.opts.title}</AlertDialogTitle>
            {state.opts.body && (
              <AlertDialogDescription className="mt-2 text-[14px] leading-relaxed opacity-75">{state.opts.body}</AlertDialogDescription>
            )}
            {state.opts.input && (
              <Input
                ref={inputRef}
                variant="bare"
                value={inputValue}
                placeholder={state.opts.input.placeholder}
                aria-label={state.opts.input.label ?? state.opts.title}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && close(inputValue.trim() === "" ? null : inputValue)}
                className="mt-3 w-full rounded-xl border border-white/20 bg-black/30 px-3 py-2 text-[14px] text-white placeholder:text-white/35 focus:border-white/50"
              />
            )}
            <div className="mt-4 flex justify-end gap-2">
              <Button
                variant="bare"
                size="none"
                className="rounded-full border border-white/20 px-4 py-1.5 text-[13px] text-white/85 hover:text-white"
                onClick={() => close(null)}
              >
                Cancel
              </Button>
              <Button
                ref={confirmRef}
                variant="bare"
                size="none"
                className={`rounded-full px-4 py-1.5 text-[13px] font-semibold ${state.opts.danger ? confirmClassName : "bg-white text-black hover:bg-white/90"}`}
                onClick={() => close(state.opts.input ? (inputValue.trim() === "" ? null : inputValue) : true)}
              >
                {state.opts.confirmLabel ?? (state.opts.input ? "Save" : "Confirm")}
              </Button>
            </div>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </ConfirmCtx.Provider>
  );
}

export function useConfirm() {
  const confirm = useContext(ConfirmCtx);
  if (!confirm) throw new Error("useConfirm requires a <ConfirmProvider> ancestor");
  return confirm;
}

/* ── File pick ─────────────────────────────────────────────────────────── */

/** Styled file picker replacing raw <input type="file">. Hidden native input
 * stays in the tree (form semantics + OS picker), visuals come from the skin. */
export function FilePick({
  label,
  onFiles,
  accept,
  multiple,
  disabled,
  className,
  "aria-label": ariaLabel,
}: {
  label: ReactNode;
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  return (
    <>
      <Button
        variant="bare"
        size="none"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        onClick={() => inputRef.current?.click()}
        className={className}
      >
        {label}
      </Button>
      {/* focusable input kept for keyboard/picker semantics; visually hidden */}
      <Input
        ref={inputRef}
        id={id}
        variant="bare"
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onFiles(files);
          e.target.value = "";
        }}
      />
    </>
  );
}

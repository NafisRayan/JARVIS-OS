"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

/* Shared, dependency-free select primitive for both UI skins. Replaces every
 * native <select>: a styled trigger button plus a portal'd listbox popover
 * that flips up near the viewport bottom. The public API mirrors the native
 * element — value, onChange({target:{value}}), disabled, and <option>
 * children — so existing call sites keep their shape while the look comes
 * from the skin via className. */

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
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width?: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const selected = options.find((o) => o.value === value);

  const openMenu = useCallback(() => {
    if (disabled || options.length === 0) return;
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    // Position is captured at open time — reading layout during render is
    // both a lint error and a paint-order hazard.
    const r = triggerRef.current?.getBoundingClientRect();
    if (r) {
      const menuH = Math.min(options.length * 44 + 16, 320);
      const flip = r.bottom + menuH > window.innerHeight && r.top > menuH;
      const left = Math.max(8, Math.min(r.left, window.innerWidth - 248));
      setPos(flip ? { left, bottom: window.innerHeight - r.top + 6, width: r.width } : { left, top: r.bottom + 6, width: r.width });
    }
    setOpen(true);
  }, [disabled, options, value]);

  const commit = useCallback(
    (v: string) => {
      setOpen(false);
      triggerRef.current?.focus();
      if (v !== value) onChange(v);
    },
    [onChange, value],
  );

  // Close on outside press and Escape; return focus to the trigger.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target instanceof Node)) return;
      if (!triggerRef.current?.contains(e.target) && !listRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  // Keyboard listbox navigation while open.
  const onListKeyDown = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (step !== 0) {
      e.preventDefault();
      setActive((a) => {
        for (let i = 1; i <= options.length; i++) {
          const candidate = (((a + step * i) % options.length) + options.length) % options.length;
          if (!options[candidate]?.disabled) return candidate;
        }
        return a;
      });
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(options.findIndex((o) => !o.disabled));
    } else if (e.key === "End") {
      e.preventDefault();
      for (let i = options.length - 1; i >= 0; i--) {
        if (!options[i]?.disabled) { setActive(i); break; }
      }
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const opt = options[active];
      if (opt && !opt.disabled) commit(opt.value);
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  // Keep the active option in view.
  useLayoutEffect(() => {
    if (!open) return;
    // Keyboard contract: focus the listbox itself so ArrowDown/Up/Home/End/
    // Enter land on its onKeyDown. Without this the trigger keeps focus, its
    // handler early-returns while open, and a keyboard user can open menus
    // but never change a value.
    listRef.current?.focus();
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const menuStyle: React.CSSProperties = pos ?? {};

  return (
    <>
      {/* Flex row keeps the label and chevron on one line: as plain inline
          content the svg could wrap under the label (header trigger bug). */}
      <button
        type="button"
        ref={triggerRef}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={(e) => {
          if (open) return; // the popover owns the keyboard while open
          if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openMenu();
          }
        }}
        className={`inline-flex max-w-full items-center gap-1.5 ${className ?? ""}`}
      >
        <span className="min-w-0 truncate">{selected ? renderLabel(selected.value) : options[0] ? renderLabel(options[0].value) : "—"}</span>
        <svg aria-hidden viewBox="0 0 16 16" className="ml-auto size-3.5 shrink-0 opacity-60">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {/* `open` can only become true from a client interaction, so the portal
         render never runs during SSR. */}
      {open &&
        createPortal(
          <div
            ref={listRef}
            role="listbox"
            aria-label={ariaLabel}
            aria-activedescendant={`${listboxId}-${active}`}
            tabIndex={0}
            onKeyDown={onListKeyDown}
            className={`fixed z-[80] min-w-[176px] max-w-[min(320px,calc(100vw-16px))] ${menuClassName ?? ""}`}
            style={{ ...menuStyle, maxHeight: 320, overflowY: "auto" }}
          >
            {options.map((o, i) => (
              <SelectItem
                key={o.value}
                id={`${listboxId}-${i}`}
                idx={i}
                active={active}
                opt={o}
                selected={o.value === value}
                setActive={setActive}
                commit={commit}
                label={renderLabel(o.value)}
              />
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

function SelectItem({
  id,
  idx,
  active,
  opt,
  selected,
  setActive,
  commit,
  label,
}: {
  id: string;
  idx: number;
  active: number;
  opt: SelectOption;
  selected: boolean;
  setActive: (i: number) => void;
  commit: (v: string) => void;
  label: ReactNode;
}) {
  // Distinguish real pointer movement from the scroll-into-view hover storm.
  const lastMove = useRef(0);
  return (
    <div
      id={id}
      data-idx={idx}
      role="option"
      aria-selected={selected}
      aria-disabled={opt.disabled || undefined}
      onPointerMove={() => {
        const now = Date.now();
        if (now - lastMove.current < 64) return;
        lastMove.current = now;
        setActive(idx);
      }}
      onClick={() => !opt.disabled && commit(opt.value)}
      className={`flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left ${opt.disabled ? "cursor-default opacity-40" : ""} ${selected ? "font-semibold" : ""}`}
      data-highlighted={active === idx || undefined}
    >
      {label}
    </div>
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
  const dialogRef = useRef<HTMLDivElement | null>(null);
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
      {state && (
        createPortal(
          <>
            {/* Backdrop cancels with null, matching the Cancel button — one
                consistent "cancelled" value for every dismiss path. */}
            <div className="fixed inset-0 z-[90] bg-black/55 backdrop-blur-[2px]" onPointerDown={() => close(null)} />
            <div
              ref={dialogRef}
              role="alertdialog"
              aria-modal="true"
              aria-label={state.opts.title}
              onKeyDown={(e) => {
                // Modal contract: Escape cancels; Tab stays inside the dialog
                // (native confirm/prompt trapped all keyboard focus).
                if (e.key === "Escape") {
                  e.stopPropagation();
                  close(null);
                } else if (e.key === "Tab") {
                  const focusables = dialogRef.current?.querySelectorAll<HTMLElement>("button, input, [tabindex]:not([tabindex='-1'])");
                  if (!focusables?.length) return;
                  const first = focusables[0];
                  const last = focusables[focusables.length - 1];
                  if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                  } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                  }
                }
              }}
              className={`fixed left-1/2 top-1/2 z-[95] w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl p-5 ${panelClassName}`}
            >
              <h3 className="text-[15px] font-semibold">{state.opts.title}</h3>
              {state.opts.body && <p className="mt-2 text-[14px] leading-relaxed opacity-75">{state.opts.body}</p>}
              {state.opts.input && (
                <input
                  autoFocus
                  value={inputValue}
                  placeholder={state.opts.input.placeholder}
                  aria-label={state.opts.input.label ?? state.opts.title}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && close(inputValue.trim() === "" ? null : inputValue)}
                  className="mt-3 w-full rounded-xl border border-white/20 bg-black/30 px-3 py-2 text-[14px] text-white outline-none placeholder:text-white/35 focus:border-white/50"
                />
              )}
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" className="rounded-full border border-white/20 px-4 py-1.5 text-[13px] text-white/85 hover:text-white" onClick={() => close(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  autoFocus={!state.opts.input}
                  className={`rounded-full px-4 py-1.5 text-[13px] font-semibold ${state.opts.danger ? confirmClassName : "bg-white text-black hover:bg-white/90"}`}
                  onClick={() => close(state.opts.input ? (inputValue.trim() === "" ? null : inputValue) : true)}
                >
                  {state.opts.confirmLabel ?? (state.opts.input ? "Save" : "Confirm")}
                </button>
              </div>
            </div>
          </>,
          document.body,
        )
      )}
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
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        onClick={() => inputRef.current?.click()}
        className={className}
      >
        {label}
      </button>
      {/* focusable input kept for keyboard/picker semantics; visually hidden */}
      <input
        ref={inputRef}
        id={id}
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

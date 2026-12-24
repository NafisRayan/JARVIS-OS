"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCloseOnLeave } from "@/hooks/useCloseOnLeave";

export type ConfirmOptions = {
  title: string;
  body?: string;
  confirmLabel?: string;
  danger?: boolean;
  /** When set, the dialog shows a text input and resolves with its string
   * (null on cancel) instead of a boolean — replaces window.prompt. */
  input?: { label?: string; initial?: string; placeholder?: string };
};

type ConfirmResult = string | boolean | null;

const ConfirmCtx = createContext<((opts: ConfirmOptions) => Promise<ConfirmResult>) | null>(null);

/** Promise-based replacement for window.confirm / window.prompt. Mounted once
 * in the root layout; call it through `useConfirm`. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ opts: ConfirmOptions; resolve: (v: ConfirmResult) => void } | null>(null);
  const [inputValue, setInputValue] = useState("");
  const confirmRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Resolve outside the setState updater: updaters must be pure (StrictMode
  // double-invokes them in dev, which would double-resolve the promise).
  const close = useCallback((v: ConfirmResult) => {
    setState((s) => {
      if (s) queueMicrotask(() => s.resolve(v));
      return null;
    });
  }, []);
  const confirm = useCallback((opts: ConfirmOptions) => {
    if (opts.input) setInputValue(opts.input.initial ?? "");
    return new Promise<ConfirmResult>((resolve) => setState({ opts, resolve }));
  }, []);

  useCloseOnLeave(state !== null, () => close(null));

  const opts = state?.opts;
  const submit = () => close(opts?.input ? (inputValue.trim() === "" ? null : inputValue) : true);

  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <AlertDialog open={state !== null} onOpenChange={(open) => !open && close(null)}>
        {opts && (
          <AlertDialogContent
            {...(opts.body ? {} : { "aria-describedby": undefined })}
            // Radix focuses Cancel first; the confirm button (or the text
            // input) takes focus instead, like the native dialogs.
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              (opts.input ? inputRef.current : confirmRef.current)?.focus();
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>{opts.title}</AlertDialogTitle>
              {opts.body && <AlertDialogDescription>{opts.body}</AlertDialogDescription>}
            </AlertDialogHeader>
            {opts.input && (
              <Input
                ref={inputRef}
                value={inputValue}
                placeholder={opts.input.placeholder}
                aria-label={opts.input.label ?? opts.title}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submit()}
              />
            )}
            <AlertDialogFooter>
              <Button variant="secondary" onClick={() => close(null)}>
                Cancel
              </Button>
              <Button ref={confirmRef} variant={opts.danger ? "destructive" : "default"} onClick={submit}>
                {opts.confirmLabel ?? (opts.input ? "Save" : "Confirm")}
              </Button>
            </AlertDialogFooter>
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

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { startAuthentication } from "@simplewebauthn/browser";
import { toast } from "sonner";
import { Dialog as DialogPrimitive } from "radix-ui";
import { CenteredCard, CenteredPage } from "@/components/CenteredCard";
import { Field, Notice } from "@/components/shared/kit";
import { applyLang, useT } from "@/lib/i18n";
import { THEME_STORAGE } from "./prefs-boot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function applyTheme(theme: string) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_STORAGE, theme);
  } catch {
    /* ignore */
  }
}

const PUBLIC = ["/login", "/pair"];

/** Global client prefs: theme, UI language and the idle app lock. */
export function AppPrefs() {
  const pathname = usePathname() ?? "";
  const isPublic = PUBLIC.some((p) => pathname.startsWith(p));
  const [idleMin, setIdleMin] = useState(0);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (isPublic) return;
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((s: { theme?: string; uiLanguage?: string; idleLockMinutes?: number } | null) => {
        if (!s) return;
        if (s.theme) applyTheme(s.theme);
        if (s.uiLanguage) {
          applyLang(s.uiLanguage);
          window.dispatchEvent(new CustomEvent("jarvis:lang", { detail: s.uiLanguage }));
        }
        setIdleMin(s.idleLockMinutes ?? 0);
      })
      .catch(() => {});
    const onTheme = (e: Event) => applyTheme(String((e as CustomEvent).detail));
    const onLang = (e: Event) => applyLang(String((e as CustomEvent).detail));
    const onSettings = (e: Event) => {
      const d = (e as CustomEvent).detail as { idleLockMinutes?: number };
      if (typeof d?.idleLockMinutes === "number") setIdleMin(d.idleLockMinutes);
    };
    window.addEventListener("jarvis:theme", onTheme);
    window.addEventListener("jarvis:lang", onLang);
    window.addEventListener("jarvis:settings", onSettings);
    return () => {
      window.removeEventListener("jarvis:theme", onTheme);
      window.removeEventListener("jarvis:lang", onLang);
      window.removeEventListener("jarvis:settings", onSettings);
    };
  }, [isPublic]);

  // Idle lock: any input resets the timer.
  const timer = useRef<number | null>(null);
  const arm = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    if (!idleMin || locked) return;
    timer.current = window.setTimeout(() => {
      // Real lock: drop the session cookie so the APIs are closed too (and a
      // reload lands on /login). Unlocking signs back in.
      void fetch("/api/auth/logout", { method: "POST", keepalive: true }).catch(() => {});
      // Toasts stack above the lock and may quote private content.
      toast.dismiss();
      setLocked(true);
    }, idleMin * 60_000);
  }, [idleMin, locked]);
  useEffect(() => {
    if (isPublic || !idleMin) return;
    arm();
    const evs = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    evs.forEach((e) => window.addEventListener(e, arm, { passive: true }));
    return () => {
      evs.forEach((e) => window.removeEventListener(e, arm));
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [arm, idleMin, isPublic]);

  if (isPublic || !locked) return null;
  return <LockScreen onUnlock={() => setLocked(false)} />;
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const t = useT();
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");

  async function withPass(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passphrase: pass }) });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.ok) onUnlock();
    else setErr(data.error ?? "Wrong passphrase");
  }

  async function withPasskey() {
    try {
      const opts = await fetch("/api/auth/webauthn/login-options", { method: "POST" }).then((r) => r.json());
      if (!opts.available) return setErr("No passkey registered on this account.");
      const response = await startAuthentication({ optionsJSON: opts });
      const res = await fetch("/api/auth/webauthn/login-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response }),
      });
      if (res.ok) onUnlock();
      else setErr(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Passkey failed");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Passkey failed");
    }
  }

  return (
    // Not dismissible: `open` is fixed and there is no onOpenChange, so Escape
    // and outside clicks do nothing. Radix traps focus and makes the app inert.
    <DialogPrimitive.Root open>
      <DialogPrimitive.Portal>
        {/* Not the shared DialogContent: that one is a floating panel over a
            translucent backdrop that fades in. A lock must hide the app
            completely from the first frame, so this is one opaque layer above
            everything else. */}
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-[9999] overflow-y-auto bg-background outline-none"
        >
          <CenteredPage>
            <CenteredCard
              title={
                <DialogPrimitive.Title asChild>
                  <span>{t("lock.title")}</span>
                </DialogPrimitive.Title>
              }
            >
              <form onSubmit={withPass} className="grid gap-4">
                <Field label="Passphrase">
                  {(id) => <Input id={id} type="password" autoFocus value={pass} onChange={(e) => setPass(e.target.value)} />}
                </Field>
                {err && <Notice>{err}</Notice>}
                <div className="grid gap-2">
                  <Button type="submit">{t("lock.unlock")}</Button>
                  <Button variant="outline" onClick={() => void withPasskey()}>
                    {t("lock.passkey")}
                  </Button>
                </div>
              </form>
            </CenteredCard>
          </CenteredPage>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

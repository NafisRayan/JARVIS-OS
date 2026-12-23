"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { startAuthentication } from "@simplewebauthn/browser";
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
    <div role="dialog" aria-modal="true" aria-label={t("lock.title")} className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/90 p-6 text-white backdrop-blur">
      <form onSubmit={withPass} className="w-full max-w-sm">
        <h2 className="mb-6 text-3xl font-medium uppercase tracking-tight">{t("lock.title")}</h2>
        <Input
          variant="bare"
          type="password"
          autoFocus
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          aria-label="Passphrase"
          className="w-full rounded-xl border border-white/20 bg-black px-4 py-3 outline-none focus:border-white"
        />
        {err && (
          <p role="alert" className="mt-3 text-sm text-red-400">
            {err}
          </p>
        )}
        <div className="mt-5 flex gap-3">
          <Button variant="bare" size="none" type="submit" className="flex-1 rounded-full bg-white px-5 py-2.5 font-medium text-black">
            {t("lock.unlock")}
          </Button>
          <Button variant="bare" size="none" type="button" onClick={() => void withPasskey()} className="flex-1 rounded-full border border-white/30 px-5 py-2.5">
            {t("lock.passkey")}
          </Button>
        </div>
      </form>
    </div>
  );
}

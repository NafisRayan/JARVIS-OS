"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Login in the /os design language: near-black canvas, mono micro-labels,
 * hairline field, white pill. Serves both /os and /basic. */
export default function LoginPage() {
  const router = useRouter();
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    let res: Response;
    try {
      res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passphrase }),
      });
    } catch {
      setBusy(false);
      setError("Could not reach the server.");
      return;
    }
    setBusy(false);
    if (res.ok) {
      router.push("/os");
      router.refresh();
    } else if (res.status === 429) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setError(body.error ?? "Too many attempts. Try again later.");
    } else {
      setError("Wrong passphrase, sir.");
    }
  }

  // Passkey (fingerprint / Face ID / Windows Hello) sign-in, when registered.
  async function passkey() {
    setError("");
    setBusy(true);
    try {
      const opts = await fetch("/api/auth/webauthn/login-options", { method: "POST" }).then((r) => r.json());
      if (!opts.available) {
        setError("No passkey registered yet — add one in Settings → Security.");
        return;
      }
      const { startAuthentication } = await import("@simplewebauthn/browser");
      const response = await startAuthentication({ optionsJSON: opts });
      const res = await fetch("/api/auth/webauthn/login-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response }),
      });
      if (res.ok) {
        router.push("/os");
        router.refresh();
      } else {
        setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Passkey failed.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Passkey failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-os-bg px-4 font-os-sans text-os-bright">
      <div className="w-full max-w-[420px] py-10">
        <span className="mb-3.5 block font-os-mono text-[11px] tracking-widest text-os-grey">SECURITY</span>
        <h1 className="text-[clamp(36px,6vw,72px)] leading-[0.94] font-medium tracking-[-0.028em] uppercase">
          Jarvis
        </h1>
        <p className="mt-3 text-[15px] text-os-grey-2">Identify yourself to continue.</p>

        <form onSubmit={submit} className="mt-9">
          <Label className="block gap-0 text-[length:inherit] leading-[inherit] font-normal select-text">
            <span className="mb-2 block font-os-mono text-[11px] tracking-[0.05em] text-os-soft">PASSPHRASE</span>
            <Input
              variant="bare"
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              autoComplete="current-password"
              autoFocus
              className="w-full rounded-[10px] border border-os-hairline bg-os-field px-4 py-[13px] text-base text-os-bright outline-none transition-colors duration-250 ease-os focus:border-os-bright"
            />
          </Label>
          {error && (
            <p role="alert" className="mt-3 font-os-mono text-[11px] tracking-[0.05em] text-danger">
              ✕ {error.toUpperCase()}
            </p>
          )}
          <Button
            variant="bare"
            size="none"
            type="submit"
            disabled={busy || !passphrase}
            className="mt-6 w-full rounded-full bg-os-bright py-4 text-base font-medium text-os-ink transition-transform duration-250 ease-os enabled:hover:scale-[1.02] disabled:cursor-default disabled:opacity-35"
          >
            {busy ? "VERIFYING…" : "Enter"}
          </Button>
          <Button
            variant="bare"
            size="none"
            type="button"
            onClick={() => void passkey()}
            disabled={busy}
            className="mt-3 w-full rounded-full border border-os-hairline py-3.5 font-os-mono text-[11px] tracking-[0.08em] text-os-soft transition-colors hover:border-os-bright hover:text-os-bright disabled:opacity-35"
          >
            USE PASSKEY
          </Button>
        </form>
      </div>

      <p className="fixed inset-x-0 bottom-[max(20px,env(safe-area-inset-bottom))] text-center font-os-mono text-[10px] tracking-widest text-os-grey">
        JARVIS · SINGLE-USER TERMINAL
      </p>
    </div>
  );
}

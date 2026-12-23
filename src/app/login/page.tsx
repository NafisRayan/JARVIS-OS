"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CenteredCard, CenteredPage } from "@/components/CenteredCard";
import { Field, Notice } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Login. Serves both /os and /basic. */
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
    <CenteredPage>
      <CenteredCard title="Jarvis" description="Identify yourself to continue.">
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Passphrase">
            {(id) => (
              <Input
                id={id}
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                autoComplete="current-password"
                autoFocus
              />
            )}
          </Field>
          {error && <Notice>{error}</Notice>}
          <div className="grid gap-2">
            <Button type="submit" disabled={busy || !passphrase}>
              {busy ? "Verifying…" : "Enter"}
            </Button>
            <Button variant="outline" onClick={() => void passkey()} disabled={busy}>
              Use passkey
            </Button>
          </div>
        </form>
      </CenteredCard>
    </CenteredPage>
  );
}

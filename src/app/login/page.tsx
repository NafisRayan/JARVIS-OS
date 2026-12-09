"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LoginPage() {
  const router = useRouter();
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passphrase }),
    });
    setBusy(false);
    if (res.ok) {
      router.push("/os");
      router.refresh();
    } else {
      setError("Wrong passphrase, sir.");
    }
  }
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <form
        onSubmit={submit}
        className="w-full max-w-sm space-y-4 rounded-3xl border border-border bg-surface p-8"
      >
        <div className="flex items-center justify-center gap-3">
          <div className="grad-brand h-8 w-8 rounded-xl" />
          <h1 className="text-display text-center text-foreground">JARVIS</h1>
        </div>
        <p className="text-center text-sm text-muted">Identify yourself to continue</p>
        <input
          type="password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          placeholder="Passphrase"
          autoFocus
          className="w-full rounded-xl border border-border bg-input px-4 py-3 text-sm outline-none focus:border-foreground"
        />
        {error && (
          <p role="alert" className="text-sm font-medium text-danger">
            ✕ {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || !passphrase}
          className="grad-brand-deep w-full rounded-full py-3 text-sm font-medium text-white hover:opacity-90"
        >
          {busy ? "Verifying…" : "Enter"}
        </button>
      </form>
    </div>
  );
}

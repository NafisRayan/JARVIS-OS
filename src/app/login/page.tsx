"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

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
    } else {
      setError("Wrong passphrase, sir.");
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center overflow-hidden bg-os-bg px-4 font-os-sans text-os-bright">
      <div className="w-full max-w-[420px] py-10">
        <span className="mb-3.5 block font-os-mono text-[11px] tracking-widest text-os-grey">SECURITY</span>
        <h1 className="text-[clamp(36px,6vw,72px)] leading-[0.94] font-medium tracking-[-0.028em] uppercase">
          Jarvis
        </h1>
        <p className="mt-3 text-[15px] text-os-grey-2">Identify yourself to continue.</p>

        <form onSubmit={submit} className="mt-9">
          <label className="block">
            <span className="mb-2 block font-os-mono text-[11px] tracking-[0.05em] text-os-soft">PASSPHRASE</span>
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              autoComplete="current-password"
              autoFocus
              className="w-full rounded-[10px] border border-os-hairline bg-os-field px-4 py-[13px] text-base text-os-bright outline-none transition-colors duration-250 ease-os focus:border-os-bright"
            />
          </label>
          {error && (
            <p role="alert" className="mt-3 font-os-mono text-[11px] tracking-[0.05em] text-danger">
              ✕ {error.toUpperCase()}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || !passphrase}
            className="mt-6 w-full rounded-full bg-os-bright py-4 text-base font-medium text-os-ink transition-transform duration-250 ease-os enabled:hover:scale-[1.02] disabled:cursor-default disabled:opacity-35"
          >
            {busy ? "VERIFYING…" : "Enter"}
          </button>
        </form>
      </div>

      <p className="fixed inset-x-0 bottom-[max(20px,env(safe-area-inset-bottom))] text-center font-os-mono text-[10px] tracking-widest text-os-grey">
        JARVIS · SINGLE-USER TERMINAL
      </p>
    </div>
  );
}

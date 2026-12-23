"use client";

import { useParams, useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Landing page for a scanned pairing QR (/pair/<code>). Public: it trades the
 * single-use code for this device's own revocable session. */
export default function PairPage() {
  return (
    <Suspense fallback={null}>
      <PairForm />
    </Suspense>
  );
}

function PairForm() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function pair(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/pair/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, name: name.trim() || undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Pairing failed.");
        return;
      }
      router.push("/os");
      router.refresh();
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-os-bg px-4 font-os-sans text-os-bright">
      <form onSubmit={pair} className="w-full max-w-[420px] py-10">
        <span className="mb-3.5 block font-os-mono text-[11px] tracking-widest text-os-grey">PAIR DEVICE</span>
        <h1 className="text-[clamp(32px,6vw,56px)] leading-[0.94] font-medium tracking-[-0.028em] uppercase">Jarvis</h1>
        <p className="mt-3 text-[15px] text-os-grey-2">
          Code <span className="font-os-mono text-os-bright">{code}</span>. Name this device to finish pairing.
        </p>
        <Label className="mt-8 block gap-0 text-[length:inherit] leading-[inherit] font-normal select-text">
          <span className="mb-2 block font-os-mono text-[11px] tracking-[0.05em] text-os-soft">DEVICE NAME</span>
          <Input
            variant="bare"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Pixel 9"
            maxLength={64}
            className="w-full rounded-[10px] border border-os-hairline bg-os-field px-4 py-[13px] text-base text-os-bright outline-none focus:border-os-bright"
          />
        </Label>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-400">
            {error}
          </p>
        )}
        <Button
          variant="bare"
          size="none"
          type="submit"
          disabled={busy}
          className="mt-6 w-full rounded-full bg-os-bright px-6 py-3 font-medium text-os-bg disabled:opacity-50"
        >
          {busy ? "Pairing…" : "Pair this device"}
        </Button>
      </form>
    </div>
  );
}

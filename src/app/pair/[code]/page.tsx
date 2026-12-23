"use client";

import { useParams, useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { CenteredCard, CenteredPage } from "@/components/CenteredCard";
import { Field, Notice } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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
    <CenteredPage>
      <CenteredCard
        title="Pair with Jarvis"
        description={
          <>
            Code <span className="font-mono text-foreground">{code}</span>. Name this device to finish pairing.
          </>
        }
      >
        <form onSubmit={pair} className="grid gap-4">
          <Field label="Device name">
            {(id) => (
              <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pixel 9" maxLength={64} />
            )}
          </Field>
          {error && <Notice>{error}</Notice>}
          <Button type="submit" disabled={busy}>
            {busy ? "Pairing…" : "Pair this device"}
          </Button>
        </form>
      </CenteredCard>
    </CenteredPage>
  );
}

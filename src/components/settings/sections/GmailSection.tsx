"use client";

import { useState } from "react";
import { Hint, SectionCard, Status } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { readJson, useResource } from "../api";

type AuthBody = { connected?: boolean; authUrl?: string; error?: string };
type GmailState = "connected" | "disconnected" | "unconfigured" | "error";

const COPY: Record<GmailState | "loading", string> = {
  loading: "Checking…",
  connected: "Connected — JARVIS can read your inbox and create drafts.",
  disconnected: "Not connected yet.",
  unconfigured: "Requires GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET in .env.local (see README).",
  error: "Status unknown — check server logs.",
};

async function loadGmail(signal?: AbortSignal): Promise<GmailState> {
  const res = await fetch("/api/gmail/auth", { signal });
  const body = await readJson<AuthBody>(res);
  if (!res.ok) return body?.error?.includes("not configured") ? "unconfigured" : "error";
  return body?.connected ? "connected" : "disconnected";
}

export function useGmail(active: boolean) {
  const { state, data, reload } = useResource(loadGmail, active);
  return { connection: data ?? (state.status === "error" ? "error" : "loading"), reload } as const;
}

/** Google / Gmail OAuth connection status + connect button. */
export function GmailSection({ connection }: { connection: GmailState | "loading" }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function connect() {
    setBusy(true);
    setStatus("");
    try {
      const body = await readJson<AuthBody>(await fetch("/api/gmail/auth"));
      if (body?.authUrl) {
        window.location.href = body.authUrl;
        return;
      }
      setStatus(body?.error ?? "Gmail connection failed");
    } catch {
      setStatus("Gmail connection failed — network error");
    }
    setBusy(false);
  }

  return (
    <SectionCard title="Gmail" description="Google OAuth — lets the agent read your inbox and draft replies.">
      <Hint className="break-words">{COPY[connection]}</Hint>
      {(connection === "disconnected" || connection === "error") && (
        <Button onClick={() => void connect()} disabled={busy} className="self-start">
          {busy ? "Opening…" : "Connect Gmail"}
        </Button>
      )}
      <Status>{status}</Status>
    </SectionCard>
  );
}

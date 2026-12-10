"use client";

import { useEffect, useState } from "react";
import { Card, Hint, Pill, Status } from "../fields";
import { isAbort, readJson } from "./api";

type GmailState = "loading" | "connected" | "disconnected" | "unconfigured" | "error";
type AuthBody = { connected?: boolean; authUrl?: string; error?: string };

const COPY: Record<GmailState, string> = {
  loading: "CHECKING…",
  connected: "CONNECTED — JARVIS can read your inbox and create drafts.",
  disconnected: "NOT CONNECTED",
  unconfigured: "Requires GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET in .env.local (see README).",
  error: "STATUS UNKNOWN — check server logs.",
};

function classify(res: Response, body: AuthBody | null): GmailState {
  if (!res.ok) return body?.error?.includes("not configured") ? "unconfigured" : "error";
  return body?.connected ? "connected" : "disconnected";
}

/** Google / Gmail OAuth connection status + connect button. */
export function GmailSection() {
  const [state, setState] = useState<GmailState>("loading");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/gmail/auth", { signal: ctrl.signal })
      .then(async (res) => setState(classify(res, await readJson<AuthBody>(res))))
      .catch((err: unknown) => {
        if (!isAbort(err)) setState("error");
      });
    return () => ctrl.abort();
  }, []);

  async function connect() {
    setBusy(true);
    setStatus("");
    try {
      const res = await fetch("/api/gmail/auth");
      const body = await readJson<AuthBody>(res);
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
    <Card title="Gmail">
      <Hint>Google OAuth — lets the agent read your inbox and draft replies.</Hint>
      <p className="mt-5 font-os-mono text-[12px] tracking-[0.05em] break-words text-os-soft">{COPY[state]}</p>
      {(state === "disconnected" || state === "error") && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Pill variant="primary" onClick={() => void connect()} disabled={busy}>
            {busy ? "OPENING…" : "CONNECT GMAIL"}
          </Pill>
        </div>
      )}
      <Status>{status}</Status>
    </Card>
  );
}

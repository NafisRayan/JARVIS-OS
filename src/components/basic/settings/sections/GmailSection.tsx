"use client";

import { btnBrand } from "../fields";
import type { GmailStatus } from "./api";

type Props = {
  status: GmailStatus;
  onConnect: () => void;
};

const COPY: Record<GmailStatus, string> = {
  connected: "Connected ✓ — JARVIS can read your inbox and create drafts.",
  disconnected: "Not connected yet.",
  unconfigured: "Requires GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET in .env.local (see README).",
  loading: "Checking…",
  error: "Status unknown — check server logs.",
};

/** Gmail OAuth connection status + connect button. */
export function GmailSection({ status, onConnect }: Props) {
  return (
    <>
      <h2 className="text-sm font-medium text-foreground">Gmail</h2>
      <p className="text-xs text-muted">{COPY[status]}</p>
      {status !== "connected" && status !== "unconfigured" && (
        <button onClick={onConnect} className={btnBrand}>
          Connect Gmail
        </button>
      )}
    </>
  );
}

"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Card, Hint, IconPill, Status } from "../fields";

const code = "rounded bg-os-tag px-1.5 py-0.5 font-os-mono text-[12px] break-all text-[#e8e8e8]";

/** Hook secret for inbound webhooks (POST /api/hooks/<source>). */
export function WebhooksSection({ hookSecret }: { hookSecret: string }) {
  const [status, setStatus] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(hookSecret);
      setStatus("Copied to clipboard");
    } catch {
      setStatus("Copy failed — select the text manually");
    }
  }

  return (
    <Card title="Webhooks">
      <Hint>
        External systems POST to <code className={code}>/api/hooks/&lt;source&gt;</code> with header{" "}
        <code className={code}>x-hook-secret</code> to inject events into JARVIS&apos;s context (referenced by automation
        rules).
      </Hint>
      <span className="mt-5 mb-2 block font-os-mono text-[11px] tracking-[0.05em] text-[#cfcfcf]">HOOK SECRET</span>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 rounded-[10px] border border-os-hairline bg-os-field px-4 py-[13px] font-os-mono text-[13px] break-all text-os-soft select-all">
          {hookSecret || "(empty — generated on first webhook call)"}
        </p>
        {hookSecret && (
          <IconPill label="Copy hook secret" onClick={() => void copy()}>
            <Copy aria-hidden className="size-4" />
          </IconPill>
        )}
      </div>
      <Status>{status}</Status>
    </Card>
  );
}

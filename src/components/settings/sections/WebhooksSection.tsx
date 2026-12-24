"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Field, IconButton, SectionCard, Status } from "@/components/shared/kit";
import { Input } from "@/components/ui/input";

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
    <SectionCard
      title="Webhooks"
      description={
        <>
          External systems POST to <code className="font-mono break-all">/api/hooks/&lt;source&gt;</code> with header{" "}
          <code className="font-mono">x-hook-secret</code> to inject events into JARVIS&apos;s context (referenced by automation
          rules).
        </>
      }
    >
      <Field label="Hook secret">
        {(id) => (
          <div className="flex items-center gap-2">
            <Input
              id={id}
              readOnly
              value={hookSecret}
              placeholder="Empty — generated on first webhook call"
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1"
            />
            {hookSecret && (
              <IconButton label="Copy hook secret" variant="secondary" onClick={() => void copy()}>
                <Copy aria-hidden />
              </IconButton>
            )}
          </div>
        )}
      </Field>
      <Status>{status}</Status>
    </SectionCard>
  );
}

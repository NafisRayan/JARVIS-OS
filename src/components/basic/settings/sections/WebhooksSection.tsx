"use client";

/** Webhook hook secret display (generated server-side on first call). */
export function WebhooksSection({ hookSecret }: { hookSecret: string }) {
  return (
    <>
      <h2 className="text-sm font-medium text-foreground">Hook secret</h2>
      <p className="text-xs text-muted">
        External systems POST to <code className="font-mono">/api/hooks/&lt;source&gt;</code> with
        header <code className="font-mono">x-hook-secret</code> to inject events into JARVIS&apos;s
        context (referenced by automation rules).
      </p>
      <p className="break-all rounded-xl border border-border bg-input px-3 py-2 font-mono text-xs text-muted">
        {hookSecret || "(empty — generated on first webhook call)"}
      </p>
    </>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/components/chat/parity/kit";
import { Notice, SectionCard } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";

type Diag = {
  app: { name: string; version: string; commit: string | null };
  runtime: Record<string, unknown>;
  provider: { name: string; model: string; health: { ok: boolean; latencyMs: number; error?: string } };
  lastCron: string | null;
  logs: Array<{ at: string; level: string; msg: string }>;
};

function clientInfo() {
  return {
    userAgent: navigator.userAgent,
    screen: `${screen.width}x${screen.height}@${window.devicePixelRatio}`,
    language: navigator.language,
    online: navigator.onLine,
    memoryGB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
  };
}

/** Versions, provider health and recent logs, downloadable as a report. */
export function DiagnosticsSection() {
  const [d, setD] = useState<Diag | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    api<Diag>("/api/diagnostics")
      .then((diag) => {
        setD(diag);
        setErr("");
      })
      .catch((e: Error) => setErr(e.message));
  }, []);
  useEffect(load, [load]);

  function download() {
    if (!d) return;
    const blob = new Blob([JSON.stringify({ ...d, client: clientInfo(), at: new Date().toISOString() }, null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `jarvis-problem-report-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  return (
    <SectionCard title="Diagnostics">
      {err && <Notice>{err}</Notice>}
      {d && (
        <>
          <div className="grid gap-1 font-mono text-xs break-words text-muted-foreground">
            <span>
              {d.app.name} {d.app.version} {d.app.commit ? `(${d.app.commit})` : ""}
            </span>
            <span>
              Node {String(d.runtime.node)} · {String(d.runtime.platform)} · {String(d.runtime.memoryGB)} GB · DB {String(d.runtime.db)} (
              {Math.round(Number(d.runtime.dbBytes) / 1024)} KB)
            </span>
            <span>
              Provider {d.provider.name} ({d.provider.model}) — {d.provider.health.ok ? `OK ${d.provider.health.latencyMs} ms` : `failed: ${d.provider.health.error}`}
            </span>
            <span>Last scheduled run: {d.lastCron ?? "never"}</span>
            <span>
              This device: {clientInfo().screen} · {clientInfo().language} · {clientInfo().online ? "online" : "offline"}
            </span>
          </div>
          <pre className="max-h-64 overflow-auto rounded-md bg-control p-3 font-mono text-xs break-words whitespace-pre-wrap text-muted-foreground">
            {d.logs.length ? d.logs.map((l) => `${l.at.slice(11, 19)} ${l.level.toUpperCase()} ${l.msg}`).join("\n") : "No log lines yet."}
          </pre>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!d} onClick={download}>
          Download problem report
        </Button>
        <Button variant="secondary" onClick={load}>
          Refresh
        </Button>
      </div>
    </SectionCard>
  );
}

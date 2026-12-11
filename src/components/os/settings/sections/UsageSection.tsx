"use client";

import { useEffect, useState } from "react";
import { Card, Hint, List } from "../fields";
import { isAbort, readJson } from "./api";

type Totals = { requests?: number; promptTokens?: number; completionTokens?: number };
type RouteRow = { route: string; requests: number; promptTokens: number; completionTokens: number; avgDurationMs: number };
type UsageBody = { since?: string; totals?: Totals; byRoute?: RouteRow[]; error?: string };
type Load = { state: "loading" | "error" } | { state: "ready"; data: UsageBody };

const fmt = (n: number) => n.toLocaleString();

/** Model usage over the last 30 days (read-only). */
export function UsageSection() {
  const [load, setLoad] = useState<Load>({ state: "loading" });

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/usage", { signal: ctrl.signal })
      .then(async (res) => {
        const body = await readJson<UsageBody>(res);
        if (!res.ok || !body) throw new Error(String(res.status));
        setLoad({ state: "ready", data: body });
      })
      .catch((err: unknown) => {
        if (!isAbort(err)) setLoad({ state: "error" });
      });
    return () => ctrl.abort();
  }, []);

  const totals = load.state === "ready" ? load.data.totals : undefined;
  const routes = load.state === "ready" ? (load.data.byRoute ?? []) : [];
  const tokens = (totals?.promptTokens ?? 0) + (totals?.completionTokens ?? 0);

  return (
    <Card title="Usage">
      <Hint>Model calls and tokens over the last 30 days.</Hint>
      {load.state === "loading" && <p className="mt-5 font-os-mono text-xs text-os-grey-2">LOADING USAGE…</p>}
      {load.state === "error" && <p role="status" className="mt-5 font-os-mono text-xs text-os-grey-2">FAILED TO LOAD USAGE</p>}
      {load.state === "ready" && (
        <>
          <dl className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-[10px] border border-os-hairline px-4 py-3">
              <dt className="font-os-mono text-[10px] tracking-[0.05em] text-os-grey-2">MODEL CALLS</dt>
              <dd className="mt-1 text-[26px] font-medium tracking-[-0.02em] break-all">{fmt(totals?.requests ?? 0)}</dd>
            </div>
            <div className="rounded-[10px] border border-os-hairline px-4 py-3">
              <dt className="font-os-mono text-[10px] tracking-[0.05em] text-os-grey-2">TOKENS</dt>
              <dd className="mt-1 text-[26px] font-medium tracking-[-0.02em] break-all">{fmt(tokens)}</dd>
            </div>
          </dl>
          {routes.length > 0 && (
            <List className="max-h-[260px]">
              {routes.map((r) => (
                <li key={r.route} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-os-bright/[0.08] px-4 py-2.5 last:border-b-0">
                  <span className="min-w-0 font-os-mono text-[12px] break-all">{r.route}</span>
                  <span className="font-os-mono text-[11px] tracking-[0.04em] text-os-grey-2">
                    {fmt(r.requests)} CALLS · {fmt(r.promptTokens + r.completionTokens)} TOK · {fmt(r.avgDurationMs)} MS
                  </span>
                </li>
              ))}
            </List>
          )}
        </>
      )}
    </Card>
  );
}

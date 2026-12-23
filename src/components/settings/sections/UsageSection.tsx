import { Hint, ListRow, List, Notice, SectionCard } from "@/components/shared/kit";
import { Skeleton } from "@/components/ui/skeleton";
import { getJson, useResource } from "../api";

type Totals = { requests?: number; promptTokens?: number; completionTokens?: number };
type RouteRow = { route: string; requests: number; promptTokens: number; completionTokens: number; avgDurationMs: number };
type UsageBody = { totals?: Totals; byRoute?: RouteRow[] };

const loadUsage = (signal?: AbortSignal) => getJson<UsageBody>("/api/usage", signal);
export const useUsage = (active: boolean) => useResource(loadUsage, active);

const fmt = (n: number) => n.toLocaleString();

/** Model usage over the last 30 days (read-only). */
export function UsageSection({ usage }: { usage: ReturnType<typeof useUsage> }) {
  const { totals, byRoute = [] } = usage.data ?? {};
  const stats = [
    { label: "Model calls", value: totals?.requests ?? 0 },
    { label: "Tokens", value: (totals?.promptTokens ?? 0) + (totals?.completionTokens ?? 0) },
  ];
  return (
    <SectionCard title="Usage" description="Model calls and tokens over the last 30 days.">
      {usage.state.status === "idle" && <Skeleton role="status" aria-label="Loading usage" className="h-14 w-full" />}
      {usage.state.status === "error" && <Notice>Failed to load usage</Notice>}
      {usage.data && (
        <>
          <dl className="grid grid-cols-2 gap-4">
            {stats.map((s) => (
              <div key={s.label}>
                <dt className="text-sm text-muted-foreground">{s.label}</dt>
                <dd className="text-2xl font-semibold tracking-tight break-all tabular-nums">{fmt(s.value)}</dd>
              </div>
            ))}
          </dl>
          {byRoute.length > 0 && (
            <List>
              {byRoute.map((r) => (
                <ListRow key={r.route} className="flex-wrap justify-between">
                  <span className="min-w-0 break-all">{r.route}</span>
                  <Hint>
                    {fmt(r.requests)} calls · {fmt(r.promptTokens + r.completionTokens)} tokens · {fmt(r.avgDurationMs)} ms
                  </Hint>
                </ListRow>
              ))}
            </List>
          )}
        </>
      )}
    </SectionCard>
  );
}

"use client";

import { useCallback, useState, type FormEvent } from "react";
import { Play } from "lucide-react";
import { Field, ListBody, ListRow, SectionCard, SubHeading } from "@/components/shared/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";
import { deleteInit, formatDate, jsonBody, notify, request, useAction, useList, type Automation, type AutomationRun } from "@/lib/data-api";
import { DataRow, DeleteButton, Meta } from "./rows";

type RunResult = { ok?: boolean; result?: string; id: number };

/** Per-rule webhook source: local draft, saved through the rule's PATCH on
 * blur / Enter when it actually changed. */
function TriggerSourceInput({
  initial,
  disabled,
  onSave,
}: {
  initial: string | null;
  disabled: boolean;
  onSave: (value: string, initial: string | null) => Promise<void>;
}) {
  const [value, setValue] = useState(initial ?? "");
  const save = () => {
    if (value.trim().toLowerCase() === (initial ?? "")) return;
    void onSave(value, initial);
  };
  return (
    <Field label="Webhook trigger source">
      {(id) => (
        <Input
          id={id}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          placeholder="e.g. github"
          disabled={disabled}
        />
      )}
    </Field>
  );
}

export function AutomationsSection({ active }: { active: boolean }) {
  const { state, loading, reload, retry } = useList<Automation>("/api/data/automations", "rules", active);
  const {
    state: runState,
    loading: runsLoading,
    reload: reloadRuns,
    retry: retryRuns,
  } = useList<AutomationRun>("/api/data/automations/runs", "runs", active);
  // Mutations refresh the rules and the run history they append to.
  const reloadAll = useCallback(
    () => Promise.all([reload(), reloadRuns()]).then(([rules, runs]) => rules && runs),
    [reload, reloadRuns],
  );
  const { busy, run } = useAction(reloadAll);
  const [runningId, setRunningId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [whenText, setWhenText] = useState("");
  const [thenText, setThenText] = useState("");

  async function saveTriggerSource(ruleId: number, raw: string, initial: string | null) {
    const next = raw.trim().toLowerCase().slice(0, 64);
    if (next === (initial ?? "")) return;
    await run(
      request("/api/data/automations", jsonBody("PATCH", { id: ruleId, triggerSource: next })),
      "Webhook source saved",
      "Save failed",
    );
  }

  async function runNow(id: number) {
    setRunningId(id);
    // Quiet: the toast below reports the rule's own result instead.
    const res = await run(
      request<RunResult>("/api/data/automations", jsonBody("POST", { id, action: "run" })),
      "Ran",
      "Run failed",
      true,
    );
    setRunningId(null);
    if (res.ok) {
      const summary = (res.data.result ?? "").slice(0, 120);
      notify("ok", `${res.data.ok ? "Ran" : "No action"}${summary ? `: ${summary}` : ""}`);
    }
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !whenText.trim() || !thenText.trim()) {
      notify("error", "Fill in name, when and then");
      return;
    }
    const res = await run(
      request("/api/data/automations", jsonBody("POST", { name, whenText, thenText })),
      "Rule created",
      "Create failed",
    );
    if (res.ok) {
      setName("");
      setWhenText("");
      setThenText("");
    }
  }

  return (
    <SectionCard
      title="Automations"
      description={
        <>
          If-then rules the agent evaluates on every scheduler tick (at most hourly per rule) using its tools — e.g. when
          &quot;an email from AWS arrived&quot; then &quot;add a todo to pay it&quot;. Trigger them anytime with Run now,
          or set a rule&apos;s webhook trigger source to fire it seconds after a matching webhook event arrives.
        </>
      }
    >
      <ListBody state={state} loading={loading} retry={retry} noun="automations" empty="No automations yet.">
        {(rules) =>
          rules.map((r) => (
            <ListRow key={r.id} className="flex-col items-stretch gap-3">
              <div className="flex items-center justify-between gap-2">
                <p className={cn("min-w-0 font-medium break-words", !r.enabled && "text-muted-foreground")}>{r.name}</p>
                <Switch
                  aria-label={`Enable automation: ${r.name}`}
                  checked={r.enabled}
                  disabled={busy}
                  onCheckedChange={() =>
                    void run(
                      request("/api/data/automations", jsonBody("PATCH", { id: r.id, enabled: !r.enabled })),
                      r.enabled ? "Automation paused" : "Automation enabled",
                      "Toggle failed",
                    )
                  }
                />
              </div>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                <dt className="text-muted-foreground">When</dt>
                <dd className="break-words">{r.whenText}</dd>
                <dt className="text-muted-foreground">Then</dt>
                <dd className="break-words">{r.thenText}</dd>
              </dl>
              <TriggerSourceInput initial={r.triggerSource} disabled={busy} onSave={(v, init) => saveTriggerSource(r.id, v, init)} />
              {(r.lastResult || r.lastCheckedAt) && (
                <div className="flex min-w-0 flex-col gap-1">
                  {r.lastResult && <Meta>Last: {r.lastResult.slice(0, 160)}</Meta>}
                  {r.lastCheckedAt && <Meta>Checked {formatDate(r.lastCheckedAt)}</Meta>}
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <Button variant="secondary" disabled={busy} onClick={() => void runNow(r.id)} aria-label={`Run automation now: ${r.name}`}>
                  <Play aria-hidden /> {runningId === r.id ? "Running…" : "Run now"}
                </Button>
                <DeleteButton
                  label={`Delete automation: ${r.name}`}
                  disabled={busy}
                  onClick={() =>
                    void run(request(`/api/data/automations?id=${r.id}`, deleteInit), "Rule removed", "Delete failed")
                  }
                />
              </div>
            </ListRow>
          ))
        }
      </ListBody>

      <form onSubmit={(e) => void create(e)} className="grid gap-4">
        <Field label="Name">
          {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Pay AWS bills" />}
        </Field>
        <Field label="When">
          {(id) => (
            <Input
              id={id}
              value={whenText}
              onChange={(e) => setWhenText(e.target.value)}
              placeholder="an unread email from AWS billing exists"
            />
          )}
        </Field>
        <Field label="Then">
          {(id) => (
            <Input id={id} value={thenText} onChange={(e) => setThenText(e.target.value)} placeholder="add a todo to pay the invoice" />
          )}
        </Field>
        <Button type="submit" disabled={busy} className="justify-self-start">
          Create automation
        </Button>
      </form>

      <section aria-label="Recent automation runs" className="grid gap-3">
        <SubHeading>Recent runs</SubHeading>
        <ListBody state={runState} loading={runsLoading} retry={retryRuns} noun="runs" empty="No runs yet — runs appear here after a rule fires.">
          {(runs) =>
            runs.map((r) => (
              <DataRow key={r.id}>
                <div className="flex items-center gap-2">
                  <Badge variant={r.ok ? "secondary" : "destructive"}>{r.ok ? "OK" : "Failed"}</Badge>
                  <span className="min-w-0 font-medium break-words">{r.ruleName}</span>
                </div>
                {r.result && <Meta>{r.result.slice(0, 160)}</Meta>}
                <Meta>{formatDate(r.createdAt)}</Meta>
              </DataRow>
            ))
          }
        </ListBody>
      </section>
    </SectionCard>
  );
}

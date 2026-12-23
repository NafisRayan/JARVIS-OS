"use client";

import { useCallback, useState, type FormEvent } from "react";
import { Play, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { Card, Field, TextInput } from "../settings/fields";
import { deleteInit, formatDate, jsonBody, request, useAction, useList, type Automation, type AutomationRun } from "@/lib/data-api";
import { Description, FlashLine, GhostButton, IconButton, ListBody, Meta, PrimaryButton, Tag, formClass, rowClass } from "./ui";
import { Button } from "@/components/ui/button";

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
    <TextInput
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      placeholder="webhook source, e.g. github"
      aria-label="Webhook trigger source"
      disabled={disabled}
      className="min-h-0 border-0 bg-transparent px-0 py-0 text-sm focus:border-0"
    />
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
  const { busy, flash, setFlash, run } = useAction(reloadAll);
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
    setFlash({ tone: "ok", text: "Running…" });
    const res = await run(
      request<RunResult>("/api/data/automations", jsonBody("POST", { id, action: "run" })),
      "Ran",
      "Run failed",
    );
    setRunningId(null);
    if (res.ok) {
      const summary = (res.data.result ?? "").slice(0, 120);
      setFlash({ tone: "ok", text: `${res.data.ok ? "Ran" : "No action"}${summary ? `: ${summary}` : ""}` });
    }
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !whenText.trim() || !thenText.trim()) {
      setFlash({ tone: "error", text: "Fill in name, when and then" });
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
    <Card title="Automations">
      <Description>
        IF-THEN rules the agent evaluates on every scheduler tick (at most hourly per rule) using its tools — e.g. WHEN
        &quot;an email from AWS arrived&quot; THEN &quot;add a todo to pay it&quot;. Trigger them anytime with Run now,
        or set a rule&apos;s HOOK source to fire it seconds after a matching webhook event arrives.
      </Description>
      <ListBody state={state} loading={loading} retry={retry} noun="automations" empty="No automations yet.">
        {(rules) =>
          rules.map((r) => (
            <li key={r.id} className="border-b border-os-bright/[0.08] py-3 last:border-b-0">
              <p className={cn("text-[15px] font-medium break-words", !r.enabled && "text-os-grey-2")}>{r.name}</p>
              <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2.5 gap-y-1.5 text-sm text-os-soft">
                <dt>
                  <Tag>WHEN</Tag>
                </dt>
                <dd className="break-words">{r.whenText}</dd>
                <dt>
                  <Tag>THEN</Tag>
                </dt>
                <dd className="break-words">{r.thenText}</dd>
              </dl>
              <div className="mt-2 flex items-center gap-2.5">
                <Tag>HOOK</Tag>
                <TriggerSourceInput initial={r.triggerSource} disabled={busy} onSave={(v, init) => saveTriggerSource(r.id, v, init)} />
              </div>
              {r.lastResult && <Meta>LAST: {r.lastResult.slice(0, 160)}</Meta>}
              {r.lastCheckedAt && <Meta>CHECKED {formatDate(r.lastCheckedAt).toUpperCase()}</Meta>}
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <Button
                  variant="bare"
                  size="none"
                  role="switch"
                  aria-checked={r.enabled}
                  aria-label={`Enable automation: ${r.name}`}
                  disabled={busy}
                  onClick={() =>
                    void run(
                      request("/api/data/automations", jsonBody("PATCH", { id: r.id, enabled: !r.enabled })),
                      r.enabled ? "Automation paused" : "Automation enabled",
                      "Toggle failed",
                    )
                  }
                  className="inline-flex min-h-10 items-center gap-2.5 rounded-full border border-os-hairline px-4 font-os-mono text-[11px] tracking-[0.06em] text-os-soft transition-colors duration-250 ease-os hover:border-os-bright hover:text-os-bright disabled:pointer-events-auto disabled:opacity-50"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "relative h-4 w-7 rounded-full transition-colors duration-250 ease-os",
                      r.enabled ? "bg-os-bright" : "bg-os-tag",
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-0.5 left-0.5 size-3 rounded-full transition-transform duration-250 ease-os",
                        r.enabled ? "translate-x-3 bg-os-ink" : "bg-os-grey-2",
                      )}
                    />
                  </span>
                  {r.enabled ? "ON" : "OFF"}
                </Button>
                <GhostButton disabled={busy} onClick={() => void runNow(r.id)} aria-label={`Run automation now: ${r.name}`}>
                  <Play aria-hidden className="size-3.5" /> {runningId === r.id ? "RUNNING…" : "RUN NOW"}
                </GhostButton>
                <IconButton
                  label={`Delete automation: ${r.name}`}
                  disabled={busy}
                  className="ml-auto"
                  onClick={() =>
                    void run(request(`/api/data/automations?id=${r.id}`, deleteInit), "Rule removed", "Delete failed")
                  }
                >
                  <Trash2 aria-hidden className="size-4" />
                </IconButton>
              </div>
            </li>
          ))
        }
      </ListBody>

      <form onSubmit={(e) => void create(e)} className={formClass}>
        <Field label="NAME">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Pay AWS bills" />
        </Field>
        <Field label="WHEN">
          <TextInput
            value={whenText}
            onChange={(e) => setWhenText(e.target.value)}
            placeholder="an unread email from AWS billing exists"
          />
        </Field>
        <Field label="THEN">
          <TextInput value={thenText} onChange={(e) => setThenText(e.target.value)} placeholder="add a todo to pay the invoice" />
        </Field>
        <PrimaryButton type="submit" disabled={busy} className="mt-4">
          CREATE AUTOMATION
        </PrimaryButton>
      </form>

      <section aria-label="Recent automation runs" className="mt-5 border-t border-os-hairline pt-5">
        <h3 className="font-os-mono text-[11px] tracking-[0.06em] text-os-grey-2">RECENT RUNS</h3>
        <div className="mt-3">
          <ListBody state={runState} loading={runsLoading} retry={retryRuns} noun="runs" empty="No runs yet — runs appear here after a rule fires.">
            {(runs) =>
              runs.map((run) => (
                <li key={run.id} className={rowClass}>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm">
                      <span
                        className={cn(
                          "font-os-mono text-[11px] tracking-[0.05em]",
                          run.ok ? "text-os-soft" : "text-os-grey-2",
                        )}
                      >
                        {run.ok ? "OK" : "FAILED"}
                      </span>{" "}
                      <span className={cn("font-medium", !run.ok && "text-os-grey-2")}>{run.ruleName}</span>
                    </p>
                    {run.result && <Meta>{run.result.slice(0, 160)}</Meta>}
                    <Meta>{formatDate(run.createdAt).toUpperCase()}</Meta>
                  </div>
                </li>
              ))
            }
          </ListBody>
        </div>
      </section>
      <FlashLine flash={flash} />
    </Card>
  );
}

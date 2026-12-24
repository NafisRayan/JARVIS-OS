"use client";

import { useEffect, useState } from "react";
import { api } from "@/components/chat/parity/kit";
import { SectionCard, Status } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import { WRITING_MODES } from "@/lib/writing-modes";
import { diffWords } from "./diff-words";

const MODES = [...WRITING_MODES, "translate"];

/** Mode id as readable text, e.g. fix_grammar is shown as "Fix grammar". */
const modeLabel = (mode: string) => mode.charAt(0).toUpperCase() + mode.slice(1).replace("_", " ");

/** Writing scratchpad (6.1): rewrite or translate text and see the changes. */
export function WriteSection({ initial = "" }: { initial?: string }) {
  const t = useT();
  const [text, setText] = useState(initial);
  const [mode, setMode] = useState<string>("improve");
  const [lang, setLang] = useState("Bangla");
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
  useEffect(() => setText(initial), [initial]);

  async function run() {
    setBusy(true);
    setStatus("");
    try {
      const r = await api<{ result: string }>("/api/writing", { method: "POST", json: { text, mode: mode === "translate" ? `translate:${lang}` : mode } });
      setOut(r.result);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
      title={t("write.title")}
      description="Improve, fix, shorten, lengthen, change tone, bullet or translate any text. Share text to JARVIS from other apps to land here."
    >
      {/* The stock Textarea sizes to its content and ignores rows. */}
      <Textarea
        className="min-h-40"
        placeholder={t("write.placeholder")}
        aria-label={t("write.placeholder")}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <SelectMenu value={mode} onChange={setMode} aria-label="Writing mode">
          {MODES.map((m) => (
            <Option key={m} value={m}>
              {modeLabel(m)}
            </Option>
          ))}
        </SelectMenu>
        {mode === "translate" && (
          <Input value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Target language" className="w-40" />
        )}
        <Button disabled={busy || !text.trim()} onClick={() => void run()}>
          {busy && <Spinner />}
          {t("action.improve")}
        </Button>
      </div>
      {out && (
        <div className="flex min-w-0 flex-col gap-3 rounded-md bg-control p-4">
          <DiffView before={text} after={out} />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(out).then(() => setStatus("Copied."))}>
              {t("action.copy")}
            </Button>
            <Button variant="secondary" onClick={() => setText(out)}>
              Use as input
            </Button>
          </div>
        </div>
      )}
      <Status>{status}</Status>
    </SectionCard>
  );
}

/** Removed words struck through, added words highlighted. */
function DiffView({ before, after }: { before: string; after: string }) {
  return (
    <p className="min-w-0 text-sm break-words whitespace-pre-wrap">
      {diffWords(before, after).map((p, k) =>
        p.t === "same" ? (
          <span key={k}>{p.w}</span>
        ) : p.t === "add" ? (
          <mark key={k} className="rounded-xs bg-success/25 text-inherit">
            {p.w}
          </mark>
        ) : (
          <del key={k} className="text-muted-foreground">
            {p.w}
          </del>
        ),
      )}
    </p>
  );
}

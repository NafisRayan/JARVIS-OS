"use client";

import { useEffect, useState } from "react";
import { Trash2, Upload } from "lucide-react";
import { useConfirm } from "@/components/chat/parity/ui";
import { BareLabel } from "../../BareLabel";
import { Card, Hint, IconPill, List, Status } from "../fields";
import { errorText, isAbort, readJson } from "./api";
import { Input } from "@/components/ui/input";

type Doc = { id: number; name: string; size: number; chunkCount?: number };
type Load = { state: "loading" | "error" } | { state: "ready"; docs: Doc[] };

const MAX_PDF_BYTES = 10_000_000; // 10 MB
const MAX_TEXT_BYTES = 400_000; // 400 KB
const FILE_ACCEPT = ".txt,.md,.json,.pdf,application/pdf,text/plain,application/json";

async function fetchDocs(signal?: AbortSignal): Promise<Doc[]> {
  const res = await fetch("/api/documents", { signal });
  const body = await readJson<{ documents?: Doc[]; error?: string }>(res);
  if (!res.ok || !body) throw new Error(errorText(body, `HTTP ${res.status}`));
  return body.documents ?? [];
}

/** Text documents indexed for RAG (search_documents tool): upload + delete. */
export function DocumentsSection() {
  const confirm = useConfirm();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    const ctrl = new AbortController();
    fetchDocs(ctrl.signal)
      .then((docs) => setLoad({ state: "ready", docs }))
      .catch((err: unknown) => {
        if (!isAbort(err)) setLoad({ state: "error" });
      });
    return () => ctrl.abort();
  }, []);

  async function refresh() {
    try {
      setLoad({ state: "ready", docs: await fetchDocs() });
    } catch {
      setStatus("Failed to reload documents");
    }
  }

  async function upload(file: File) {
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    const limit = isPdf ? MAX_PDF_BYTES : MAX_TEXT_BYTES;
    if (file.size > limit) {
      setStatus(`${file.name}: too large (${isPdf ? "10 MB" : "400 KB"} limit)`);
      return;
    }
    setStatus(`Indexing ${file.name}…`);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/documents", { method: "POST", body: form });
      const body = await readJson<{ chunks?: number; error?: string }>(res);
      setStatus(res.ok ? `Indexed ${file.name} (${body?.chunks ?? 0} chunks)` : errorText(body, "Upload failed"));
    } catch (err) {
      setStatus(`Could not read or upload ${file.name}: ${err instanceof Error ? err.message : "unknown error"}`);
    }
  }

  async function remove(d: Doc) {
    if (!(await confirm({ title: "Delete document?", body: `“${d.name}” will be permanently removed.`, confirmLabel: "Delete", danger: true }))) return;
    setBusyId(d.id);
    try {
      const res = await fetch(`/api/documents?id=${d.id}`, { method: "DELETE" });
      setStatus(res.ok ? `Deleted ${d.name}` : errorText(await readJson<{ error?: string }>(res), "Delete failed"));
      await refresh();
    } catch {
      setStatus("Delete failed — network error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card title="Documents">
      <Hint>
        Upload text or PDF documents (.txt, .md, .pdf; PDFs up to 10 MB) — the agent can search them with citations via
        the search_documents tool. Semantic search needs an embeddings model; otherwise keyword search.
      </Hint>

      <BareLabel className="mt-5 flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full bg-os-bright px-4 py-2.5 font-os-mono text-[11px] font-semibold tracking-[0.06em] text-os-ink transition-[scale,opacity] duration-250 ease-os hover:scale-[1.02] has-[:disabled]:pointer-events-none has-[:disabled]:opacity-40 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-os-bright sm:w-fit">
        <Upload aria-hidden className="size-4" />
        {uploading ? "INDEXING…" : "UPLOAD DOCUMENTS"}
        <Input
          variant="bare"
          type="file"
          aria-label="Upload documents"
          accept={FILE_ACCEPT}
          multiple
          disabled={uploading}
          className="sr-only"
          onChange={(e) => {
            const input = e.currentTarget;
            const files = Array.from(input.files ?? []);
            if (files.length === 0) return;
            // Clear the input only after the files are fully read — resetting
            // first invalidates the File handles in some Chromium builds.
            setUploading(true);
            void (async () => {
              for (const f of files) await upload(f);
              input.value = "";
              await refresh();
              setUploading(false);
            })();
          }}
        />
      </BareLabel>

      {load.state === "loading" && <p className="mt-5 font-os-mono text-xs text-os-grey-2">LOADING DOCUMENTS…</p>}
      {load.state === "error" && <p className="mt-5 font-os-mono text-xs text-os-grey-2">FAILED TO LOAD DOCUMENTS</p>}
      {load.state === "ready" && load.docs.length === 0 && (
        <p className="mt-5 font-os-mono text-xs text-os-grey-2">NO DOCUMENTS UPLOADED</p>
      )}
      {load.state === "ready" && load.docs.length > 0 && (
        <List>
          {load.docs.map((d) => (
            <li key={d.id} className="flex items-center gap-3 border-b border-os-bright/[0.08] py-2 pr-2 pl-4 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] break-all">{d.name}</p>
                <p className="mt-0.5 font-os-mono text-[10px] tracking-[0.05em] text-os-grey-2">
                  {(d.size / 1024).toFixed(1)} KB{typeof d.chunkCount === "number" ? ` · ${d.chunkCount} CHUNKS` : ""}
                </p>
              </div>
              <IconPill label={`Delete document ${d.name}`} onClick={() => void remove(d)} disabled={busyId === d.id}>
                <Trash2 aria-hidden className="size-4" />
              </IconPill>
            </li>
          ))}
        </List>
      )}
      <Status>{status}</Status>
    </Card>
  );
}

"use client";

import { useState } from "react";
import { Trash2, Upload } from "lucide-react";
import { useConfirm } from "@/components/shared/confirm";
import { FilePick } from "@/components/shared/file-pick";
import { Hint, IconButton, ListBody, ListRow, SectionCard, Status } from "@/components/shared/kit";
import { errorText, getJson, listOf, readJson, useResource } from "../api";

type Doc = { id: number; name: string; size: number; chunkCount?: number };

const MAX_PDF_BYTES = 10_000_000; // 10 MB
const MAX_TEXT_BYTES = 400_000; // 400 KB
const FILE_ACCEPT = ".txt,.md,.json,.pdf,application/pdf,text/plain,application/json";

const loadDocs = async (signal?: AbortSignal) => (await getJson<{ documents?: Doc[] }>("/api/documents", signal)).documents ?? [];

export function useDocuments(active: boolean) {
  const confirm = useConfirm();
  const res = useResource(loadDocs, active);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [status, setStatus] = useState("");

  async function refresh() {
    if (!(await res.reload())) setStatus("Failed to reload documents");
  }

  async function uploadOne(file: File) {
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
      const r = await fetch("/api/documents", { method: "POST", body: form });
      const body = await readJson<{ chunks?: number; error?: string }>(r);
      setStatus(r.ok ? `Indexed ${file.name} (${body?.chunks ?? 0} chunks)` : errorText(body, "Upload failed"));
    } catch (err) {
      setStatus(`Could not read or upload ${file.name}: ${err instanceof Error ? err.message : "unknown error"}`);
    }
  }

  async function upload(files: File[]) {
    setUploading(true);
    for (const f of files) await uploadOne(f);
    await refresh();
    setUploading(false);
  }

  async function remove(d: Doc) {
    if (!(await confirm({ title: "Delete document?", body: `“${d.name}” will be permanently removed.`, confirmLabel: "Delete", danger: true }))) return;
    setBusyId(d.id);
    try {
      const r = await fetch(`/api/documents?id=${d.id}`, { method: "DELETE" });
      setStatus(r.ok ? `Deleted ${d.name}` : errorText(await readJson<{ error?: string }>(r), "Delete failed"));
      await refresh();
    } catch {
      setStatus("Delete failed — network error");
    } finally {
      setBusyId(null);
    }
  }

  return { ...res, uploading, busyId, status, upload, remove };
}

/** Text documents indexed for RAG (search_documents tool): upload + delete. */
export function DocumentsSection({ docs }: { docs: ReturnType<typeof useDocuments> }) {
  return (
    <SectionCard
      title="Documents"
      description="Upload text or PDF documents (.txt, .md, .pdf; PDFs up to 10 MB) — the agent can search them with citations via the search_documents tool. Semantic search needs an embeddings model; otherwise keyword search."
    >
      <FilePick variant="default" accept={FILE_ACCEPT} multiple disabled={docs.uploading} onFiles={(files) => void docs.upload(files)} className="self-start">
        <Upload aria-hidden />
        {docs.uploading ? "Indexing…" : "Upload documents"}
      </FilePick>
      <ListBody state={listOf(docs.state, (d) => d)} loading={docs.loading} retry={docs.retry} noun="documents" empty="No documents uploaded.">
        {(items) =>
          items.map((d) => (
            <ListRow key={d.id}>
              <div className="min-w-0 flex-1">
                <p className="break-all">{d.name}</p>
                <Hint>
                  {(d.size / 1024).toFixed(1)} KB{typeof d.chunkCount === "number" ? ` · ${d.chunkCount} chunks` : ""}
                </Hint>
              </div>
              <IconButton label={`Delete document ${d.name}`} onClick={() => void docs.remove(d)} disabled={docs.busyId === d.id}>
                <Trash2 aria-hidden />
              </IconButton>
            </ListRow>
          ))
        }
      </ListBody>
      <Status>{docs.status}</Status>
    </SectionCard>
  );
}

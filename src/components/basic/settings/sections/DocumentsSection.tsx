"use client";

import type { DocShape } from "./api";

type Props = {
  docs: DocShape[];
  message: string;
  /** Uploads one file (called per picked file; the input is reset afterwards). */
  onUpload: (file: File) => Promise<void>;
  onDelete: (id: number) => void;
};

/** Document upload + list; the agent searches them via search_documents. */
export function DocumentsSection({ docs, message, onUpload, onDelete }: Props) {
  return (
    <>
      <h2 className="text-sm font-medium text-foreground">Documents</h2>
      <p className="text-xs text-muted">
        Upload text or PDF documents (.txt, .md, .pdf; PDFs up to 10 MB) — the agent can search them with citations
        via the search_documents tool. Semantic search needs an embeddings model; otherwise keyword search.
      </p>
      <input
        type="file"
        aria-label="Upload documents"
        accept=".txt,.md,.json,.pdf,application/pdf,text/plain,application/json"
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          // Clear the input only after the files are fully read — resetting
          // first invalidates the File handles in some Chromium builds (QA-2).
          void (async () => {
            for (const f of files) await onUpload(f);
            e.target.value = "";
          })();
        }}
        className="w-full rounded-xl border border-border bg-input px-3 py-2 text-xs file:mr-3 file:rounded-full file:border-0 file:grad-brand file:px-3 file:py-1 file:text-xs file:text-on-brand"
      />
      {docs.length === 0 && <p className="text-xs text-muted">No documents uploaded.</p>}
      <div className="space-y-2">
        {docs.map((d) => (
          <div key={d.id} className="flex flex-col gap-2 rounded-xl border border-border px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 text-sm text-foreground">
              <span className="truncate">{d.name}</span>
              <span className="ml-2 text-xs text-muted">{(d.size / 1024).toFixed(1)} KB</span>
            </div>
            <button onClick={() => onDelete(d.id)} className="shrink-0 self-start rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover">
              Delete
            </button>
          </div>
        ))}
      </div>
      {message && <p className="text-xs text-muted">{message}</p>}
    </>
  );
}

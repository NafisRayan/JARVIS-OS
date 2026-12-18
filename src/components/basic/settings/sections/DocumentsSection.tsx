"use client";

import type { DocShape } from "./api";
import { FilePick, useConfirm } from "@/components/chat/parity/ui";

type Props = {
  docs: DocShape[];
  message: string;
  /** Uploads one file (called per picked file; the input is reset afterwards). */
  onUpload: (file: File) => Promise<void>;
  onDelete: (id: number) => void;
};

/** Document upload + list; the agent searches them via search_documents. */
export function DocumentsSection({ docs, message, onUpload, onDelete }: Props) {
  const confirm = useConfirm();
  return (
    <>
      <h2 className="text-sm font-medium text-foreground">Documents</h2>
      <p className="text-xs text-muted">
        Upload text or PDF documents (.txt, .md, .pdf; PDFs up to 10 MB) — the agent can search them with citations
        via the search_documents tool. Semantic search needs an embeddings model; otherwise keyword search.
      </p>
      <FilePick
        label="Choose files"
        aria-label="Upload documents"
        accept=".txt,.md,.json,.pdf,application/pdf,text/plain,application/json"
        multiple
        onFiles={(files) => {
          void (async () => {
            for (const f of files) await onUpload(f);
          })();
        }}
        className="grad-brand rounded-full px-4 py-2 text-xs font-medium text-on-brand hover:opacity-90 disabled:opacity-40"
      />
      {docs.length === 0 && <p className="text-xs text-muted">No documents uploaded.</p>}
      <div className="space-y-2">
        {docs.map((d) => (
          <div key={d.id} className="flex flex-col gap-2 rounded-xl border border-border px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 text-sm text-foreground">
              <span className="truncate">{d.name}</span>
              <span className="ml-2 text-xs text-muted">{(d.size / 1024).toFixed(1)} KB</span>
            </div>
            <button
              onClick={() => {
                void confirm({ title: "Delete document?", body: d.name, confirmLabel: "Delete", danger: true }).then((ok) => ok && onDelete(d.id));
              }}
              className="shrink-0 self-start rounded-full border border-border px-3 py-1.5 text-xs hover:bg-surface-hover"
            >
              Delete
            </button>
          </div>
        ))}
      </div>
      {message && <p className="text-xs text-muted">{message}</p>}
    </>
  );
}

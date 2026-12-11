"use client";

import { useState, type FormEvent } from "react";
import { Download, Search } from "lucide-react";
import { cn } from "@/lib/cn";
import { Card, TextInput } from "../settings/fields";
import { formatDate, request, type Flash, type HistoryHit } from "@/lib/data-api";
import { Description, FlashLine, PrimaryButton, Tag, ghostLinkClass, listClass, rowClass } from "./ui";

/** Search past conversations and export the full history. */
export function HistorySection() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<HistoryHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [flash, setFlash] = useState<Flash>(null);

  async function search(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) {
      setFlash({ tone: "error", text: "Type something to search for" });
      return;
    }
    setSearching(true);
    const res = await request<{ results?: HistoryHit[] }>(`/api/history/search?q=${encodeURIComponent(q)}`);
    setSearching(false);
    if (res.ok) {
      const hits = res.data.results ?? [];
      setResults(hits);
      setFlash({ tone: "ok", text: `${hits.length} match${hits.length === 1 ? "" : "es"}` });
    } else {
      setResults([]);
      setFlash({ tone: "error", text: `Search failed — ${res.error}` });
    }
  }

  return (
    <Card title="Chat history">
      <Description>Search past conversations, or download everything as Markdown or JSON.</Description>
      <form onSubmit={(e) => void search(e)} className="flex gap-2">
        <TextInput
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search past conversations…"
          aria-label="Search chat history"
          className="min-w-0 flex-1"
        />
        <PrimaryButton type="submit" disabled={searching} aria-label="Search" className="px-4 sm:px-5">
          <Search aria-hidden className="size-3.5" />
          <span className="hidden sm:inline">{searching ? "SEARCHING…" : "SEARCH"}</span>
        </PrimaryButton>
      </form>

      <div className="mt-3 flex flex-wrap gap-2">
        <a href="/api/history/export?format=md" download className={ghostLinkClass}>
          <Download aria-hidden className="size-3.5" /> EXPORT .MD
        </a>
        <a href="/api/history/export?format=json" download className={ghostLinkClass}>
          <Download aria-hidden className="size-3.5" /> EXPORT .JSON
        </a>
      </div>

      <FlashLine flash={flash} />

      {results !== null && results.length > 0 && (
        <ul className={cn(listClass, "mt-3")}>
          {results.map((h) => (
            <li key={h.id} className={rowClass}>
              <div className="min-w-0 flex-1 py-2">
                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                  <Tag>{h.role.toUpperCase()}</Tag>
                  <span className="font-os-mono text-[11px] tracking-[0.04em] text-os-grey-2">{formatDate(h.createdAt)}</span>
                </div>
                <p className="text-sm leading-relaxed break-words whitespace-pre-wrap text-os-soft">{h.content}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

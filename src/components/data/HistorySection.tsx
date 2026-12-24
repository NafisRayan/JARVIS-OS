"use client";

import { useState, type FormEvent } from "react";
import { Download, Search } from "lucide-react";
import { List, SectionCard, Status } from "@/components/shared/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate, notify, request, type HistoryHit } from "@/lib/data-api";
import { DataRow, Meta } from "./rows";

/** Search past conversations and export the full history. */
export function HistorySection() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<HistoryHit[] | null>(null);
  const [searching, setSearching] = useState(false);

  async function search(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) {
      notify("error", "Type something to search for");
      return;
    }
    setSearching(true);
    const res = await request<{ results?: HistoryHit[] }>(`/api/history/search?q=${encodeURIComponent(q)}`);
    setSearching(false);
    if (res.ok) {
      setResults(res.data.results ?? []);
    } else {
      setResults(null);
      notify("error", `Search failed — ${res.error}`);
    }
  }

  return (
    <SectionCard title="Chat history" description="Search past conversations, or download everything as Markdown or JSON.">
      <form onSubmit={(e) => void search(e)} className="flex gap-2">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search past conversations…"
          aria-label="Search chat history"
          className="min-w-0 flex-1"
        />
        <Button type="submit" disabled={searching} aria-label="Search">
          <Search aria-hidden />
          <span className="hidden sm:inline">{searching ? "Searching…" : "Search"}</span>
        </Button>
      </form>

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="secondary">
          <a href="/api/history/export?format=md" download>
            <Download aria-hidden /> Export .md
          </a>
        </Button>
        <Button asChild variant="secondary">
          <a href="/api/history/export?format=json" download>
            <Download aria-hidden /> Export .json
          </a>
        </Button>
      </div>

      {results !== null && <Status>{`${results.length} match${results.length === 1 ? "" : "es"}`}</Status>}

      {results !== null && results.length > 0 && (
        <List>
          {results.map((h) => (
            <DataRow key={h.id}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{h.role}</Badge>
                <Meta>{formatDate(h.createdAt)}</Meta>
              </div>
              <p className="break-words whitespace-pre-wrap text-muted-foreground">{h.content}</p>
            </DataRow>
          ))}
        </List>
      )}
    </SectionCard>
  );
}

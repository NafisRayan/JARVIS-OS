"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "./icons";

/** Searchable model picker, mirroring the reference's model dropdown. */
export function ModelMenu({
  current,
  onSelect,
  onClose,
  align,
}: {
  current: string;
  onSelect: (m: string) => void;
  onClose: () => void;
  align: "left" | "right";
}) {
  const [query, setQuery] = useState("");
  const [models, setModels] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Menu mounts on open: outside-click and Escape both dismiss it.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  useEffect(() => {
    fetch("/api/models")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.models)) setModels(d.models);
        else setError(typeof d?.error === "string" ? d.error : "Could not load models");
      })
      .catch(() => setError("Could not load models"));
  }, []);

  const filtered = (models ?? []).filter((m) =>
    m.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div
      ref={rootRef}
      className={`menu-elevated absolute z-30 w-72 max-w-[calc(100vw-24px)] rounded-2xl border border-border bg-surface p-2 ${
        align === "right" ? "bottom-full right-0 mb-2" : "left-0 top-full mt-2"
      }`}
    >
      <Input variant="bare"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search models…"
        className="w-full rounded-xl border border-border bg-input px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted focus:border-link"
      />
      <div className="mt-1 max-h-64 overflow-y-auto">
        {models === null && !error && (
          <p className="px-3 py-2 text-sm text-muted">Loading models…</p>
        )}
        {error && <p className="px-3 py-2 text-sm text-muted">{error} — set it in Settings.</p>}
        {models !== null && filtered.length === 0 && (
          <p className="px-3 py-2 text-sm text-muted">No models match “{query}”</p>
        )}
        {filtered.map((m) => (
          <Button variant="bare" size="none"
            key={m}
            onClick={() => onSelect(m)}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-foreground hover:bg-surface-hover"
          >
            <Icon.Check className={`h-4 w-4 shrink-0 ${m === current ? "text-link" : "opacity-0"}`} />
            <span className="truncate">{m}</span>
          </Button>
        ))}
      </div>
      <Link
        href="/basic/settings"
        className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-foreground hover:bg-surface-hover"
      >
        <Icon.Settings className="h-4 w-4 text-muted" />
        Change provider in Settings
      </Link>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = {
  model: string;
  onChange: (model: string) => void;
  onError: (message: string) => void;
};

/** Model switcher: lists the provider's /models with search, PATCHes the pick. */
export function ModelMenu({ model, onChange, onError }: Props) {
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<string[] | null>(null);
  // A transient /api/models failure must not cache "no models" for the whole
  // session — `models === [] && failed` refetches on the next open.
  const [fetchFailed, setFetchFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    setQuery("");
    setOpen(true);
    // Refetch after a failed load or a genuinely empty list (provider may have
    // been configured since the last open).
    if ((models && models.length > 0 && !fetchFailed) || loading) return;
    setLoading(true);
    setFetchFailed(false);
    fetch("/api/models")
      .then((r) => (r.ok ? (r.json() as Promise<{ models?: string[] }>) : { models: [] }))
      .then((d) => setModels(d.models ?? []))
      .catch(() => {
        setModels([]);
        setFetchFailed(true);
      })
      .finally(() => setLoading(false));
  }

  async function pick(m: string) {
    setOpen(false);
    try {
      const res = await fetch("/api/models", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: m }),
      });
      if (res.ok) onChange(m);
      else onError("Model change failed");
    } catch {
      onError("Model change failed");
    }
  }

  const q = query.trim().toLowerCase();
  const filtered = models?.filter((m) => !q || m.toLowerCase().includes(q)) ?? [];
  const item = "block w-full truncate rounded-[9px] px-3.5 py-3 text-left font-os-mono text-[12.5px]";

  return (
    <div ref={rootRef} className="relative min-w-0">
      <Button
        variant="bare"
        size="none"
        onClick={toggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-tip="Change model"
        aria-label="Change model"
        className="flex max-w-full items-center gap-1 border-b border-dashed border-os-bright/40 pb-px text-os-bright hover:border-solid"
      >
        <span className="truncate">{model || "NO MODEL"}</span>
        <ChevronDown aria-hidden className="size-3.5 shrink-0" />
      </Button>

      {open && (
        <div className="absolute top-[calc(100%+10px)] left-0 z-80 w-[min(480px,calc(100vw-32px))] rounded-[18px] border border-os-hairline bg-os-panel/90 p-2 shadow-[0_24px_70px_rgba(0,0,0,0.55)] backdrop-blur-[14px]">
          <Input
            variant="bare"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="SEARCH MODELS"
            aria-label="Search models"
            autoComplete="off"
            autoFocus
            className="mx-3 my-1.5 w-[calc(100%-24px)] border-b border-os-hairline bg-transparent px-1.5 py-2.5 font-os-mono text-base tracking-[0.05em] text-os-bright outline-none placeholder:text-os-grey sm:mx-[22px] sm:w-[calc(100%-44px)] sm:text-[13px]"
          />
          <div role="listbox" aria-label="Models" className="mt-1 max-h-[300px] overflow-y-auto px-3 pb-3 os-scrollbar sm:px-[22px]">
            {loading && <p className={cn(item, "text-os-grey")}>LOADING…</p>}
            {models?.length === 0 && <p className={cn(item, "text-os-grey")}>NO MODELS — SET BASE URL + KEY IN SETTINGS</p>}
            {models && models.length > 0 && filtered.length === 0 && <p className={cn(item, "text-os-grey")}>NO MATCHES</p>}
            {filtered.map((m) => (
              <Button
                variant="bare"
                size="none"
                key={m}
                role="option"
                aria-selected={m === model}
                onClick={() => void pick(m)}
                className={cn(
                  item,
                  "mb-0.5 transition-colors duration-150",
                  m === model ? "bg-os-bright text-os-ink" : "text-os-soft hover:bg-os-bright/[0.07] hover:text-os-bright",
                )}
              >
                {m}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

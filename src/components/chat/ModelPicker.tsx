"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronsUpDown, Settings } from "lucide-react";
import { toast } from "sonner";
import { useCloseOnLeave } from "@/hooks/useCloseOnLeave";
import { cn } from "@/lib/cn";
import { Hint, Tip } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { refreshProviders, watchActiveProvider } from "./providers-store";

export type ModelPickerProps = {
  /** Current model id; "" when none is set. */
  model: string;
  /** Called after the server accepted the pick. */
  onChange: (model: string) => void;
  /** Shows a "Change provider in Settings" link. A "#/..." value is a plain
   * hash link (/os views listen to hashchange, which next/link skips). */
  settingsHref?: string;
  /** Layout only. */
  className?: string;
};

/** Searchable model switcher for both UIs. Lists the active provider's models,
 * saves the pick, and keeps the shared provider list in step. */
export function ModelPicker({ model, onChange, settingsHref, className }: ModelPickerProps) {
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const request = useRef(0);
  useCloseOnLeave(open, () => setOpen(false));

  // The cached list belongs to the provider it came from: drop it, and any
  // response still in flight, when the active provider changes.
  useEffect(
    () =>
      watchActiveProvider(() => {
        request.current++;
        setModels(null);
      }),
    [],
  );

  // Every open refetches (a failed or empty list must not stick), while a
  // previously loaded list stays on screen.
  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) return;
    const id = ++request.current;
    setError("");
    fetch("/api/models")
      .then((r) => r.json())
      .then((d: { models?: unknown; error?: unknown } | null) => {
        if (id !== request.current) return;
        if (Array.isArray(d?.models)) setModels(d.models as string[]);
        else setError(typeof d?.error === "string" ? d.error : "Could not load models");
      })
      .catch(() => {
        if (id === request.current) setError("Could not load models");
      });
  }

  async function pick(next: string) {
    setOpen(false);
    try {
      const res = await fetch("/api/models", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: next }),
      });
      if (!res.ok) throw new Error();
    } catch {
      toast.error("Model change failed");
      return;
    }
    onChange(next);
    void refreshProviders(); // Settings shows the profile's new model
  }

  const settingsLabel = (
    <>
      <Settings aria-hidden /> Change provider in Settings
    </>
  );

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tip label={model || "Choose a model"}>
        <PopoverTrigger asChild>
          <Button variant="outline" aria-label={`Change model, current: ${model || "none"}`} className={cn("min-w-0 shrink justify-between", className)}>
            <span className="truncate">{model ? model.split("/").pop() : "No model"}</span>
            <ChevronsUpDown aria-hidden className="opacity-50" />
          </Button>
        </PopoverTrigger>
      </Tip>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-1rem)] p-0">
        <Command defaultValue={model} filter={(value, search) => (value.toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0)}>
          <CommandInput placeholder="Search models…" aria-label="Search models" />
          <CommandList label="Models">
            {models === null && !error && (
              <div className="flex justify-center py-6">
                <Spinner aria-label="Loading models" />
              </div>
            )}
            {models === null && error && <Hint className="px-3 py-6 text-center">{error}. Check the provider in Settings.</Hint>}
            {models?.length === 0 && <Hint className="px-3 py-6 text-center">No models. Set the base URL and key in Settings.</Hint>}
            {models && models.length > 0 && (
              <>
                <CommandEmpty>No models match.</CommandEmpty>
                <CommandGroup>
                  {models.map((m) => (
                    <CommandItem key={m} value={m} onSelect={() => void pick(m)}>
                      <Check aria-hidden className={cn(m !== model && "invisible")} />
                      <span className="min-w-0 break-all">{m}</span>
                      {m === model && <span className="sr-only">(current)</span>}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
        {settingsHref && (
          // Outside Command: cmdk turns Enter into "select the highlighted item".
          <div className="border-t p-1">
            <Button asChild variant="ghost" size="sm" className="w-full justify-start">
              {settingsHref.startsWith("#") ? (
                <a href={settingsHref} onClick={() => setOpen(false)}>
                  {settingsLabel}
                </a>
              ) : (
                <Link href={settingsHref} onClick={() => setOpen(false)}>
                  {settingsLabel}
                </Link>
              )}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

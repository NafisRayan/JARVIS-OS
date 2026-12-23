"use client";

import { useEffect, useRef } from "react";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { useProviders } from "./useProviders";
import { watchActiveProvider, type ActiveProviderInfo } from "./providers-store";

type Props = {
  /** Called whenever the active provider changes — picked here, or switched,
   * edited or deleted in Settings (both stay mounted in /os). */
  onSwitched: (active: ActiveProviderInfo) => void;
  onError?: (message: string) => void;
  /** Layout only. */
  className?: string;
};

/** Composer-header quick switch between provider profiles. Renders
 * nothing until there are at least two profiles to switch between, but keeps
 * the header in sync with the active provider either way. */
export function ProviderSwitch({ onSwitched, onError, className }: Props) {
  const { providers, activeId, activate } = useProviders();
  const onSwitchedRef = useRef(onSwitched);
  useEffect(() => {
    onSwitchedRef.current = onSwitched;
  }, [onSwitched]);
  useEffect(() => watchActiveProvider((a) => onSwitchedRef.current(a)), []);

  if (!providers || providers.length < 2) return null;

  async function pick(id: number) {
    if (!(await activate(id))) onError?.("Provider switch failed");
  }

  return (
    <SelectMenu
      aria-label="Provider"
      value={activeId != null ? String(activeId) : ""}
      onChange={(v) => void pick(Number(v))}
      className={className}
    >
      {providers.map((p) => (
        <Option key={p.id} value={String(p.id)}>
          {p.name}
        </Option>
      ))}
    </SelectMenu>
  );
}

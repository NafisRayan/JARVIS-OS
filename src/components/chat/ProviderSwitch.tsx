"use client";

import { useEffect, useRef } from "react";
import { useProviders } from "./useProviders";
import { watchActiveProvider, type ActiveProviderInfo } from "./providers-store";

type Props = {
  /** Called whenever the active provider changes — picked here, or switched,
   * edited or deleted in Settings (both stay mounted in /os). */
  onSwitched: (active: ActiveProviderInfo) => void;
  onError?: (message: string) => void;
  className?: string;
};

/** Composer-header quick switch between provider profiles. A native select
 * (keyboard + screen-reader friendly) styled by each skin via className.
 * Renders nothing until there are at least two profiles to switch between,
 * but keeps the header in sync with the active provider either way. */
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
    <select
      aria-label="Provider"
      title="Switch provider"
      value={activeId ?? ""}
      onChange={(e) => void pick(Number(e.target.value))}
      className={className}
    >
      {providers.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

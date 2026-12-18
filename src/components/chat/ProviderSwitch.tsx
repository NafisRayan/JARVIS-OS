"use client";

import { useEffect, useRef } from "react";
import { Option, SelectMenu } from "./parity/ui";
import { useProviders } from "./useProviders";
import { watchActiveProvider, type ActiveProviderInfo } from "./providers-store";

type Props = {
  /** Called whenever the active provider changes — picked here, or switched,
   * edited or deleted in Settings (both stay mounted in /os). */
  onSwitched: (active: ActiveProviderInfo) => void;
  onError?: (message: string) => void;
  className?: string;
  menuClassName?: string;
};

/** Composer-header quick switch between provider profiles. A shared SelectMenu
 * listbox (custom popover, keyboard + screen-reader friendly) themed by each
 * skin via className/menuClassName. Renders nothing until there are at least
 * two profiles to switch between, but keeps the header in sync with the
 * active provider either way. */
export function ProviderSwitch({ onSwitched, onError, className, menuClassName }: Props) {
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
      menuClassName={menuClassName}
    >
      {providers.map((p) => (
        <Option key={p.id} value={String(p.id)}>
          {p.name}
        </Option>
      ))}
    </SelectMenu>
  );
}

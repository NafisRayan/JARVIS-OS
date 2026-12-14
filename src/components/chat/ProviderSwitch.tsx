"use client";

import { useProviders, type PublicProvider } from "./useProviders";

type Props = {
  /** Called with the newly active profile (its model + capability flags). */
  onSwitched: (provider: PublicProvider) => void;
  onError?: (message: string) => void;
  className?: string;
};

/** Composer-header quick switch between provider profiles. A native select
 * (keyboard + screen-reader friendly) styled by each skin via className.
 * Renders nothing until there are at least two profiles to switch between. */
export function ProviderSwitch({ onSwitched, onError, className }: Props) {
  const { providers, activeId, activate } = useProviders();
  if (!providers || providers.length < 2) return null;

  async function pick(id: number) {
    const p = await activate(id);
    if (p) onSwitched(p);
    else onError?.("Provider switch failed");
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

import type { ComponentProps, ComponentType, ReactNode } from "react";

/* The two skins (/os, /basic) ship field components with the same API but
 * different looks. Shared parity sections take the skin's kit as a prop so
 * one implementation renders natively in both UIs. */
export type SegmentedTabItem<T extends string = string> = {
  id: T;
  label: string;
  icon?: ComponentType<{ className?: string }>;
};

export type Kit = {
  Card: ComponentType<{ title: string; children: ReactNode; className?: string }>;
  Field: ComponentType<{ label: string; children: ReactNode }>;
  TextInput: ComponentType<ComponentProps<"input">>;
  TextArea: ComponentType<ComponentProps<"textarea">>;
  Select: ComponentType<ComponentProps<"select">>;
  Check: ComponentType<{ label: string } & Omit<ComponentProps<"input">, "type">>;
  Hint: ComponentType<{ children: ReactNode; className?: string }>;
  Status: ComponentType<{ children: ReactNode }>;
  Pill: ComponentType<{ variant?: "primary" | "secondary" } & ComponentProps<"button">>;
  IconPill: ComponentType<{ label: string } & ComponentProps<"button">>;
  SegmentedTabs: <T extends string>(props: {
    items: readonly SegmentedTabItem<T>[];
    active: T;
    onSelect: (id: T) => void;
    className?: string;
  }) => ReactNode;
  List: ComponentType<{ children: ReactNode; className?: string }>;
  SubLabel: ComponentType<{ children: ReactNode }>;
};

export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    ...(json !== undefined
      ? { body: JSON.stringify(json), headers: { "Content-Type": "application/json", ...(rest.headers ?? {}) } }
      : {}),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  return data;
}

/** PUT a partial settings patch (autosave). */
export function saveSettings(patch: Record<string, unknown>) {
  return api("/api/settings", { method: "PUT", json: patch });
}

export const rowCls = "flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 last:border-b-0";

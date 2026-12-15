"use client";

import { useEffect, useState } from "react";
import { DICTS, en, type Key } from "./dict";

/* Tiny i18n: t(key, vars) with English fallback; no dependency. The chosen
 * language is cached in localStorage and mirrored on <html lang/dir>. */

export const LANGUAGES = [
  { code: "en", native: "English", dir: "ltr" },
  { code: "bn", native: "বাংলা", dir: "ltr" },
  { code: "hi", native: "हिन्दी", dir: "ltr" },
  { code: "es", native: "Español", dir: "ltr" },
  { code: "fr", native: "Français", dir: "ltr" },
  { code: "de", native: "Deutsch", dir: "ltr" },
  { code: "ar", native: "العربية", dir: "rtl" },
] as const;

export const LANG_STORAGE = "jarvis-ui-language";

export function translate(lang: string, key: Key, vars?: Record<string, string | number>): string {
  const dict = DICTS[lang] ?? en;
  let s: string = dict[key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export function dirFor(lang: string): "ltr" | "rtl" {
  return LANGUAGES.find((l) => l.code === lang)?.dir ?? "ltr";
}

export function applyLang(lang: string) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = lang;
  document.documentElement.dir = dirFor(lang);
  try {
    localStorage.setItem(LANG_STORAGE, lang);
  } catch {
    /* private mode */
  }
}

function initialLang(): string {
  if (typeof window === "undefined") return "en";
  try {
    return localStorage.getItem(LANG_STORAGE) || "en";
  } catch {
    return "en";
  }
}

/** Hook: returns t() bound to the current UI language; follows changes. */
export function useT() {
  const [lang, setLang] = useState("en");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
    setLang(initialLang());
    const on = (e: Event) => setLang(String((e as CustomEvent).detail || "en"));
    window.addEventListener("jarvis:lang", on);
    return () => window.removeEventListener("jarvis:lang", on);
  }, []);
  return (key: Key, vars?: Record<string, string | number>) => translate(lang, key, vars);
}

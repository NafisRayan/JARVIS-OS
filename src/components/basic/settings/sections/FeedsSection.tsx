"use client";

import type { SettingsShape } from "./api";
import { FieldArea } from "../fields";

type Props = {
  s: SettingsShape;
  patch: (p: Partial<SettingsShape>) => void;
};

/** RSS feed list, one URL per line; autosaves via patch. */
export function FeedsSection({ s, patch }: Props) {
  return (
    <>
      <h2 className="text-sm font-medium text-foreground">News feeds (RSS, one per line)</h2>
      <FieldArea value={s.rssFeeds.join("\n")} onChange={(e) => patch({ rssFeeds: e.target.value.split("\n") })} rows={10} spellCheck={false} className="font-mono text-xs md:text-xs" />
      <p className="text-xs text-muted">Autosaves shortly after you stop typing.</p>
    </>
  );
}

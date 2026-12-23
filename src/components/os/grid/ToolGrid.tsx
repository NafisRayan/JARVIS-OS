"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { InfiniteGrid, WebGLUnsupportedError, type GridCard } from "./infinite-grid";
import { buildToolCards, gridOptionsFor } from "./tool-tiles";

type Status = "loading" | "ready" | "unsupported";

/** Full-bleed WebGL lattice of tool tiles. Drag to pan, wheel to zoom,
 * tap/click a tile to pick it. Falls back to a panning strip without WebGL. */
export function ToolGrid({ active, onPick }: { active: boolean; onPick: (title: string) => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<InfiniteGrid | null>(null);
  const onPickRef = useRef(onPick);
  const activeRef = useRef(active);
  const [status, setStatus] = useState<Status>("loading");
  const [fallbackCards, setFallbackCards] = useState<GridCard[]>([]);

  useEffect(() => {
    onPickRef.current = onPick;
    activeRef.current = active;
    gridRef.current?.setRunning(active);
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let grid: InfiniteGrid | null = null;
    const onResize = () => grid?.setOptions(gridOptionsFor(innerWidth, innerHeight));

    // Wait for webfonts so the baked tile text uses IBM Plex Mono.
    document.fonts.ready
      .then(buildToolCards)
      .then((cards) => {
        if (cancelled) return;
        try {
          grid = new InfiniteGrid(host, cards, gridOptionsFor(innerWidth, innerHeight));
        } catch (err) {
          if (!(err instanceof WebGLUnsupportedError)) console.error("Tool grid failed:", err);
          setFallbackCards(cards);
          setStatus("unsupported");
          return;
        }
        gridRef.current = grid;
        grid.setRunning(activeRef.current);
        grid.addEventListener("tilesloaded", () => setStatus("ready"));
        grid.addEventListener("tileclick", (e) => {
          const { card } = (e as CustomEvent<{ card: GridCard }>).detail;
          onPickRef.current(card.title);
        });
        addEventListener("resize", onResize);
      })
      .catch((err) => console.error("Tool tiles failed:", err));

    return () => {
      cancelled = true;
      removeEventListener("resize", onResize);
      grid?.destroy();
      gridRef.current = null;
    };
  }, []);

  return (
    <div className="absolute inset-0 overflow-hidden bg-os-bg">
      <div ref={hostRef} className="absolute inset-0 cursor-grab overflow-hidden active:cursor-grabbing" />

      {status === "loading" && (
        <p
          role="status"
          className="absolute top-1/2 left-1/2 -translate-1/2 font-os-mono text-xs tracking-[0.14em] text-os-grey-2 motion-safe:animate-os-pulse"
        >
          LOADING TILES
        </p>
      )}

      {status === "unsupported" && (
        <div className="absolute inset-0 flex items-center overflow-x-auto os-scrollbar">
          <div className="flex w-max gap-6 px-6">
            {fallbackCards.map((c) => (
              <Button
                key={c.title}
                variant="bare"
                size="none"
                onClick={() => onPick(c.title)}
                className="shrink-0 overflow-hidden rounded-md"
                aria-label={c.title}
              >
                {/* Baked data-URL canvas art: next/image adds nothing here. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.image} alt="" className="h-56 w-56 object-cover" />
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

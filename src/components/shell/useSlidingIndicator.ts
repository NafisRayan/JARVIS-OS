"use client";

import { useLayoutEffect, useRef } from "react";

/** Positions an indicator element under the active item of a segmented
 * control. The active item is the child marked `data-active="true"`.
 * Re-measures when `activeKey` changes and whenever the container resizes
 * (font swap, breakpoint change, the control moving between layouts). */
export function useSlidingIndicator<C extends HTMLElement, I extends HTMLElement>(activeKey: unknown) {
  const containerRef = useRef<C>(null);
  const indicatorRef = useRef<I>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const indicator = indicatorRef.current;
    if (!container || !indicator) return;
    const measure = () => {
      const active = container.querySelector<HTMLElement>('[data-active="true"]');
      indicator.style.opacity = active ? "1" : "0";
      if (!active) return;
      indicator.style.left = `${active.offsetLeft}px`;
      indicator.style.width = `${active.offsetWidth}px`;
    };
    measure();
    // Fallback web fonts render wider labels: once the real font swaps in,
    // re-measure even if no ResizeObserver tick observed the in-between frames.
    document.fonts?.ready.then(measure).catch(() => {});
    // One frame later, after any entry/transition layout settles.
    const raf = requestAnimationFrame(measure);
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    for (const child of container.children) ro.observe(child);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [activeKey]);

  return { containerRef, indicatorRef };
}

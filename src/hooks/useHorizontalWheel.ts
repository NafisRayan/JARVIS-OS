"use client";

import { useCallback } from "react";

/** Lets a mouse wheel scroll a horizontal scroller. Vertical wheel deltas
 * become sideways scrolling while the row can still move that way; at either
 * end the event passes through so the page keeps scrolling. Trackpads
 * (horizontal deltas) and touch stay native.
 *
 * Returns a callback ref, so it works for rows that mount conditionally. */
export function useHorizontalWheel<T extends HTMLElement>() {
  return useCallback((el: T | null) => {
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      const atStart = el.scrollLeft <= 0 && e.deltaY < 0;
      const atEnd = el.scrollLeft >= max - 1 && e.deltaY > 0;
      if (atStart || atEnd) return;
      e.preventDefault();
      // deltaMode 1 = lines (Firefox): scale to pixels.
      el.scrollBy({ left: e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
}

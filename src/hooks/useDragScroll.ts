"use client";

import { useCallback, useRef, type MouseEvent, type PointerEvent } from "react";

/** Pointer travel (px) before a press becomes a drag. */
const DRAG_SLOP = 4;

/** Drag-to-scroll for a horizontal strip: press and move with the mouse to
 * pan; the row's snap is suspended while dragging so it follows the cursor.
 * A click after a real drag is swallowed so cards don't activate. Touch and
 * pen keep native scrolling. */
export function useDragScroll<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  /** Callback ref for the scroller element. */
  const attach = useCallback((el: T | null) => {
    ref.current = el;
  }, []);
  const pointer = useRef<number | null>(null);
  const startX = useRef(0);
  const startScroll = useRef(0);
  const dragging = useRef(false);
  const suppressClick = useRef(false);

  const onPointerDown = useCallback((e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const el = ref.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    pointer.current = e.pointerId;
    dragging.current = false;
    suppressClick.current = false;
    startX.current = e.clientX;
    startScroll.current = el.scrollLeft;
  }, []);

  const onPointerMove = useCallback((e: PointerEvent) => {
    const el = ref.current;
    if (pointer.current !== e.pointerId || !el) return;
    const dx = e.clientX - startX.current;
    if (!dragging.current) {
      if (Math.abs(dx) <= DRAG_SLOP) return;
      // Capture only once it's a real drag: capturing on press would retarget
      // the click of a plain press to the row, so cards would stop activating.
      dragging.current = true;
      suppressClick.current = true;
      el.setPointerCapture(e.pointerId);
      el.style.scrollSnapType = "none";
      el.style.cursor = "grabbing";
    }
    el.scrollLeft = startScroll.current - dx;
  }, []);

  const endDrag = useCallback((e: PointerEvent) => {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    const el = ref.current;
    if (!dragging.current || !el) return;
    dragging.current = false;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    el.style.scrollSnapType = "";
    el.style.cursor = "";
  }, []);

  // Capture phase, so it runs before the card's own onClick.
  const onClickCapture = useCallback((e: MouseEvent) => {
    if (!suppressClick.current) return;
    suppressClick.current = false;
    e.preventDefault();
    e.stopPropagation();
  }, []);

  return { attach, onPointerDown, onPointerMove, onPointerUp: endDrag, onPointerCancel: endDrag, onClickCapture };
}

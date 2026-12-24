import { useEffect, useRef } from "react";

/** Tailwind's lg: from here drawers give way to docked sidebars. */
export const DOCKED = "(min-width: 64rem)";

/**
 * Close an overlay when its page goes away underneath it. The shell keeps every view
 * mounted and switches by hash, so without this a dialog opened in Chat stays
 * on top of Tools after browser Back.
 */
export function useCloseOnLeave(open: boolean, close: () => void) {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const onChange = () => latest.current();
    addEventListener("hashchange", onChange);
    return () => removeEventListener("hashchange", onChange);
  }, [open]);
}

/** Close a mobile drawer once the window is wide enough for the docked
 * sidebar, e.g. after rotating a tablet. */
export function useCloseWhenDocked(open: boolean, close: () => void) {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const docked = matchMedia(DOCKED);
    const onChange = () => docked.matches && latest.current();
    docked.addEventListener("change", onChange);
    return () => docked.removeEventListener("change", onChange);
  }, [open]);
}

import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

// jsdom implements neither: SelectMenu's layout effect scrolls the active
// option into view, and user-event's tab/overlap checks consult the rect.
// The setup file also loads for node-environment suites, where Element
// doesn't exist — guard.
if (typeof Element !== "undefined") {
  Element.prototype.scrollIntoView ??= () => {};
  // Radix (Select, Popover…) needs pointer-capture + ResizeObserver, absent in jsdom.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.getBoundingClientRect ??= () =>
    ({ x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
}

afterEach(() => {
  cleanup();
});

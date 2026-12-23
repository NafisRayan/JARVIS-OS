/* The saved sound on/off preference. Every reader and writer goes through
 * these helpers so no call site can diverge on the key or format. */

const KEY = "jarvis-sound";

/** Sound is ON unless an earlier session stored "off". Safe during SSR
 * (returns the default) and when storage is unavailable. */
export function readSoundPref(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function writeSoundPref(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // private mode / storage disabled — the in-memory toggle still works
  }
}

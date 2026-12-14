/* In-memory ring buffer of recent server log lines (diagnostics), with
 * secret scrubbing. Patches console once per process. */

export const LOG_CAPACITY = 500;

type Entry = { at: string; level: "log" | "info" | "warn" | "error"; msg: string };

const g = globalThis as unknown as { __jarvisLog?: { buf: Entry[]; patched: boolean } };
const state = (g.__jarvisLog ??= { buf: [], patched: false });

export function scrub(text: string): string {
  let t = text
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "sk-[REDACTED]")
    .replace(/gsk_[A-Za-z0-9]{8,}/g, "gsk_[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/(api[_-]?key|token|secret|password|passphrase)(["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, "$1$2[REDACTED]")
    .replace(/v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+/g, "[ENCRYPTED]");
  const pass = process.env.JARVIS_PASSPHRASE;
  if (pass && pass.length >= 4) t = t.split(pass).join("[REDACTED]");
  return t;
}

function fmt(args: unknown[]): string {
  return args
    .map((a) => {
      if (typeof a === "string") return a;
      if (a instanceof Error) return `${a.name}: ${a.message}`;
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    })
    .join(" ");
}

export function pushLog(level: Entry["level"], ...args: unknown[]) {
  state.buf.push({ at: new Date().toISOString(), level, msg: scrub(fmt(args)).slice(0, 2000) });
  if (state.buf.length > LOG_CAPACITY) state.buf.splice(0, state.buf.length - LOG_CAPACITY);
}

export function recentLogs(): Entry[] {
  return [...state.buf];
}

export function installLogCapture() {
  if (state.patched) return;
  state.patched = true;
  for (const level of ["log", "info", "warn", "error"] as const) {
    const orig = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      pushLog(level, ...args);
      orig(...args);
    };
  }
}

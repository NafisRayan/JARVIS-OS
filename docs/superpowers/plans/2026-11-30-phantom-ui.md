# Phantom UI Implementation Plan (Phase 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A fully featured parallel JARVIS chat UI at `/phantom` in the Phantom Studios aesthetic, leaving every existing UI file untouched.

**Architecture:** New route `src/app/phantom/` (server page mirrors the existing bootstrap; own layout + scoped `ph-*` CSS) and a client component family under `src/components/phantom/` that reuses `useChat`, `useVoiceOut`, `useVoiceInput`, and all `/api/*` routes. Session grouping and small helpers are duplicated phantom-locally to guarantee zero edits to `ChatClient.tsx`.

**Tech Stack:** Next 16 App Router, `@ai-sdk/react` `useChat`, React 19, plain CSS (scoped `ph-` classes), IBM Plex Mono via Google Fonts.

**Spec:** `docs/superpowers/specs/2026-11-30-phantom-ui-design.md`

---

### Task 1: Phantom helpers + unit test

**Files:**
- Create: `src/components/phantom/phantomHelpers.ts`
- Test: `tests/phantomHelpers.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { groupSessions, firstText } from "@/components/phantom/phantomHelpers";
import type { UIMessage } from "ai";

const msg = (role: "user" | "assistant", text: string): UIMessage => ({
  id: Math.random().toString(36).slice(2),
  role,
  parts: [{ type: "text", text }],
});

describe("phantomHelpers.groupSessions", () => {
  it("splits a flat message list into user-anchored sessions, newest first", () => {
    const sessions = groupSessions([msg("user", "hello"), msg("assistant", "hi there"), msg("user", "second question")]);
    expect(sessions).toHaveLength(2);
    expect(sessions[0].title).toBe("second question");
    expect(sessions[0].messages).toHaveLength(1);
    expect(sessions[1].title).toBe("hello");
    expect(sessions[1].messages).toHaveLength(2);
  });

  it("ignores leading assistant messages", () => {
    const sessions = groupSessions([msg("assistant", "boot"), msg("user", "hey")]);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].messages).toHaveLength(2);
  });

  it("truncates titles to 60 chars", () => {
    const long = "x".repeat(100);
    expect(groupSessions([msg("user", long)])[0].title).toHaveLength(60);
  });

  it("firstText joins text parts and skips non-text parts", () => {
    const m = {
      id: "1",
      role: "assistant" as const,
      parts: [
        { type: "text" as const, text: "a " },
        { type: "step-start" as const },
        { type: "text" as const, text: "b" },
      ],
    } as unknown as UIMessage;
    expect(firstText(m)).toBe("a b");
  });
});
```

- [ ] **Step 2: Run it — expect FAIL** (`npx vitest run tests/phantomHelpers.test.ts` → cannot find module)

- [ ] **Step 3: Implement `phantomHelpers.ts`**

```ts
import type { UIMessage } from "ai";

export type Msg = UIMessage;
export type Session = { title: string; messages: Msg[] };

export function firstText(m: Msg): string {
  return m.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join(" ");
}

export function groupSessions(all: Msg[]): Session[] {
  const sessions: Session[] = [];
  for (const m of all) {
    if (m.role === "user") sessions.push({ title: firstText(m).slice(0, 60), messages: [] });
    if (sessions.length) sessions[sessions.length - 1].messages.push(m);
  }
  return sessions.reverse();
}

/** Tool-name → present-progressive label, phantom chrome style. */
export const STATUS_LABELS: Record<string, string> = {
  get_news: "NEWS", web_search: "SEARCH", read_web_page: "READ",
  get_weather: "WEATHER", add_note: "NOTE", search_notes: "NOTES",
  add_todo: "TODO", complete_todo: "TODO", list_todos: "TODOS",
  add_event: "EVENT", list_events: "SCHEDULE", list_recent_emails: "INBOX",
  read_email: "EMAIL", create_email_draft: "DRAFT", make_quiz: "QUIZ",
  remember: "MEMORY", search_memory: "MEMORY",
  list_calendar_events: "CALENDAR", search_calendar_events: "CALENDAR",
  create_calendar_event: "EVENT", list_tasks: "TASKS", add_task: "TASK",
  search_documents: "DOCS", generate_image: "IMAGE",
  generate_video: "VIDEO", check_video: "VIDEO",
  set_reminder: "REMINDER", create_schedule: "SCHEDULE",
  search_history: "HISTORY", run_code: "CODE",
};

export function statusLabel(toolName: string): string {
  return STATUS_LABELS[toolName] ?? "WORKING";
}
```

- [ ] **Step 4: Run — expect PASS. Commit `feat(phantom): session helpers + tool labels`.**

---

### Task 2: Route skeleton — layout, CSS tokens, server page

**Files:**
- Create: `src/app/phantom/layout.tsx`, `src/app/phantom/phantom.css`, `src/app/phantom/page.tsx`

- [ ] **Step 1: `layout.tsx`** — loads IBM Plex Mono + scoped css; body kept plain (no global class changes):

```tsx
import type { ReactNode } from "react";
import "./phantom.css";

export const metadata = { title: "JARVIS // PHANTOM" };

export default function PhantomLayout({ children }: { children: ReactNode }) {
  return (
    <div className="ph-root">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link
        href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&display=swap"
        rel="stylesheet"
      />
      {children}
    </div>
  );
}
```

- [ ] **Step 2: `phantom.css`** — tokens + core layout (chrome, transcript, composer, tiles). Full file in the implementation; key tokens:

```css
.ph-root{
  --ph-bg:#030303; --ph-white:#fff; --ph-grey:#6f6f6f; --ph-grey2:#9a9a9a;
  --ph-hairline:rgba(255,255,255,.14); --ph-pill:rgba(255,255,255,.16); --ph-tag:#242424;
  --ph-mono:"IBM Plex Mono","Courier New",monospace;
  --ph-sans:-apple-system,"Helvetica Neue",Helvetica,Arial,"Segoe UI",sans-serif;
  --ph-ease:cubic-bezier(.22,.9,.28,1);
  position:fixed; inset:0; background:var(--ph-bg); color:var(--ph-white);
  font-family:var(--ph-sans); overflow:hidden; -webkit-font-smoothing:antialiased;
}
.ph-root .mono{font-family:var(--ph-mono);}
```

- [ ] **Step 3: `page.tsx`** — server bootstrap, same shape as `src/app/page.tsx` but duplicated:

```tsx
import { connection } from "next/server";
import { getSettings } from "@/lib/settings";
import { loadChat } from "@/lib/chatStore";
import PhantomApp from "@/components/phantom/PhantomApp";
import type { UIMessage } from "ai";

export const instant = false;

export default async function PhantomPage() {
  await connection();
  let messages: UIMessage[] = [];
  let storageError = false;
  try {
    messages = await loadChat();
  } catch {
    storageError = true;
  }
  const settings = await getSettings();
  return (
    <PhantomApp
      bootstrap={{
        messages,
        model: settings.model,
        visionCapable: settings.visionCapable,
        cloudStt: Boolean(settings.sttApiKey),
        storageError,
      }}
    />
  );
}
```

- [ ] **Step 4: `npx tsc --noEmit` (expect errors only for missing PhantomApp — created next task). Commit `feat(phantom): route skeleton + design tokens`.**

---

### Task 3: Client components

**Files (all Create, under `src/components/phantom/`):** `TopChrome.tsx`, `Transcript.tsx`, `Composer.tsx`, `HistoryGrid.tsx`, `PhantomApp.tsx`

- [ ] **Step 1: `PhantomApp.tsx`** — `useChat({ id: "jarvis-phantom", messages: bootstrap.messages, onFinish: speak, onError })`, view state `"grid" | "chat"`, mode state, image state, followups fetch to `/api/followups` after finish. Renders `TopChrome`, `HistoryGrid` (view=grid) or `Transcript`+`Composer` (view=chat).
- [ ] **Step 2: `TopChrome.tsx`** — wordmark `JARVIS®`-style mono logo, model readout, `SOUND [ON/OFF]` toggle wired to `muted/setMuted`, pill nav (`GRID | CHAT`) with sliding indicator, `DATA` / `SETTINGS` mono links to existing pages.
- [ ] **Step 3: `Transcript.tsx`** — maps `messages`: user bubble = right-aligned pill `rgba(255,255,255,.16)`; assistant = plain sans text, hairline top separator; tool parts → mono `[ LABEL ]` chip using `statusLabel`; actions row (copy, read aloud, regenerate) mono lowercase; follow-ups row; error banner `role="alert"`.
- [ ] **Step 4: `Composer.tsx`** — mode pills (CHAT/DEEP RESEARCH), attach (`input[type=file]` → FileReader data URL, preview thumb with ✕ remove), mic (`useVoiceInput`), textarea Enter-to-send, send/stop; `canSend = (text.trim() || image) && !streaming`; `sendMessage({ text, ...(image ? { files: [{ type: "file", mediaType: "image/jpeg", url: image }] } : {}) }, { body: { mode } })`.
- [ ] **Step 5: `HistoryGrid.tsx`** — sessions from `groupSessions`; desktop pointer-drag infinite wrap (port of `phantom-clone/js/infinite-grid.js` drag math: track velocity, translate rows, wrap modulo); tile = mono index + title + date + message count, hairline border; click → `onOpen(session)`; "NEW SESSION" tile first. Mobile (<768px) = snap-scroll row list.
- [ ] **Step 6: `npx tsc --noEmit` clean. Commit `feat(phantom): chat client components`.**

---

### Task 4: Gates + E2E

- [ ] `npx vitest run` — all green incl. new helper tests
- [ ] `npm run build` — green
- [ ] Dev server → login → `/phantom`: send "hello" (mock or real provider), streamed reply renders, tool chip appears when a tool fires, read-aloud `/api/tts` 200, grid tile loads a past conversation, NEW tile resets, attach preview shows, modes switch
- [ ] Existing UI unchanged: `/` renders identically (spot check), `git diff --stat origin/master -- src/components/ChatClient.tsx src/app/page.tsx src/app/globals.css` shows **no changes**
- [ ] Screenshot `qa-evidence/flows/phantom/01-chat.png`
- [ ] Final commit + handover note

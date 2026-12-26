import { tool } from "ai";
import { z } from "zod";
import { fetchFeeds } from "@/lib/tools/news";
import { webSearch, fetchPageText } from "@/lib/tools/search";
import { generateQuiz } from "@/lib/tools/quiz";
import {
  addNote,
  searchNotes,
  addTodo,
  completeTodo,
  listTodos,
  addEvent,
  listEvents,
} from "@/lib/tools/personal";
import {
  listRecentEmails,
  readEmail,
  createDraft,
  syncEmailHistory,
  isConnected,
} from "@/lib/tools/gmail";
import { getSettings } from "@/lib/settings";
import { getChatModel } from "@/lib/ai";
import type { Quiz } from "@/lib/tools/quiz";
import { rememberMemory, searchMemories } from "@/lib/tools/memory";
import { getWeather } from "@/lib/tools/weather";
import { addReminder } from "@/lib/reminders";
import { createScheduledTask } from "@/lib/scheduler";
import { generateAndStoreImage } from "@/lib/imagegen";
import { generateAndStoreVideo, checkPendingVideos } from "@/lib/videogen";
import { searchHistory } from "@/lib/history";
import {
  listCalendarEvents,
  searchCalendarEvents,
  createCalendarEvent,
  listTasks,
  addTask,
} from "@/lib/tools/google";
import { searchDocuments } from "@/lib/tools/documents";
import {
  createBrowserSession,
  getBrowserSession,
  listBrowserSessions,
  streamBrowserTurn,
} from "@/lib/browser-agent";
import { loadEnabledSkills, skillToolName } from "@/lib/skills";
import { calculate, currentDateTime, deviceInfo, type ClientDeviceInfo } from "@/lib/tools/utility";
import { applyStyle, checkImagePrompt, STYLE_PRESETS } from "@/lib/image-styles";
import { sendEmail } from "@/lib/tools/gmail";
import { createFilm, renderFilm, writeStoryboard } from "@/lib/film";
import { readInbox } from "@/lib/inbox";
import { loadMcpTools } from "@/lib/mcp";
import { after } from "next/server";
import { generateText } from "ai";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/* Local run_code network isolation (S2): a node:module register() resolve
 * hook, preloaded via --import, denies network and child-process builtin
 * imports plus http(s) URL specifiers (dynamic import() included). This
 * closes the raw-socket escape (`import("node:http")`) that the prelude's
 * fetch/WebSocket undefine never covered. */
const HOOKS_SOURCE = `// Deny network and child-process access for sandboxed run_code.
const denied = {
  "node:http": 1, "node:https": 1, "node:net": 1, "node:tls": 1,
  "node:dgram": 1, "node:http2": 1, "node:dns": 1, "node:undici": 1,
  "node:child_process": 1,
  // worker_threads: registered hooks don't apply inside user-spawned
  // workers, so a Worker could otherwise re-open network imports.
  "node:worker_threads": 1,
};
export function resolve(specifier, context, nextResolve) {
  const s = specifier.toLowerCase();
  // Exact match, case-insensitive; bare names ("http") normalize to
  // "node:http" — both forms import the same builtin.
  const bare = s.includes(":") ? undefined : denied["node:" + s];
  if (Object.hasOwn(denied, s) || bare || /^https?:\\/\\//i.test(specifier)) {
    throw new Error("Network access denied: " + specifier);
  }
  return nextResolve(specifier, context);
}
`;
const REGISTER_SOURCE = `import { register } from "node:module";
register("./hooks.mjs", import.meta.url);
`;

/** Write the deny-hook files into a fresh private temp dir per run and return
 * the register path — or null when they cannot be prepared. Null must fail
 * closed: the fallback is never run unsandboxed. A fixed shared path would
 * let a pre-planted (or stale) hooks.mjs be executed via --import unverified
 * on multi-user hosts; mkdtemp gives a wx-once dir only this run can write. */
async function prepareNetworkDenyHooks(): Promise<string | null> {
  try {
    const dir = await mkdtemp(path.join(tmpdir(), "jarvis-code-deny-"));
    await writeFile(path.join(dir, "hooks.mjs"), HOOKS_SOURCE);
    const registerPath = path.join(dir, "register.mjs");
    await writeFile(registerPath, REGISTER_SOURCE);
    return registerPath;
  } catch {
    return null;
  }
}

async function requireGmail() {
  if (!(await isConnected())) {
    throw new Error("Gmail is not connected. Connect it in Settings.");
  }
}

/** Tools that change things outside JARVIS (send, create, spend credits).
 * They run only after the owner approves the exact payload in the chat UI. */
export const APPROVAL_TOOLS = [
  "send_email",
  "create_calendar_event",
  "add_task",
  "make_film",
  "generate_video",
  "run_code",
] as const;

/** Per-request context for tools: active persona memory scope, project
 * knowledge scope, the provider in use and the client's device details. */
export type ToolContext = {
  memoryPersonaId?: number | null;
  projectId?: number | null;
  provider?: { name: string; model: string };
  clientDevice?: ClientDeviceInfo;
  /** Telegram etc.: no approval UI, so approval-gated tools are left out. */
  noApprovalUi?: boolean;
  deviceId?: number | null;
};

async function enhanceImagePrompt(prompt: string, style?: string): Promise<string> {
  try {
    const { text } = await generateText({
      model: await getChatModel(),
      system:
        "Rewrite the user's image idea into one vivid, concrete image-generation prompt (subject, setting, composition, lighting, style). At most 120 words. Reply with ONLY the prompt.",
      prompt: style ? `${prompt}
Style: ${style}` : prompt,
      maxOutputTokens: 400,
    });
    return text.trim() || prompt;
  } catch {
    return prompt; // enhancement is best-effort
  }
}

/* AI SDK tools for JARVIS. Each returns a string/JSON result that the model
 * relays; make_quiz returns structured output the client renders as an
 * interactive widget. */
export async function createJarvisTools(ctx: ToolContext = {}) {
  return (await createJarvisToolsWithMeta(ctx)).tools;
}

/** Name of the browser session dedicated to chat-driven browsing, so chat
 * never hijacks a session the user is mid-task in via the Browser view. */
const CHAT_BROWSER_SESSION_NAME = "Chat browser";

/** Tools plus the names that require owner approval in this request. */
export async function createJarvisToolsWithMeta(ctx: ToolContext = {}) {
  const settings = await getSettings();
  const mcp = ctx.noApprovalUi
    ? { tools: {}, writeTools: [] as string[], close: async () => {} }
    : await loadMcpTools();
  const gated = new Set<string>([...APPROVAL_TOOLS, ...mcp.writeTools]);
  const tools = {
    calculator: tool({
      description:
        "Evaluate a math expression exactly (+ - * / % ^, parentheses, sqrt sin cos tan log ln abs round floor ceil, pi, e). Use for any arithmetic instead of mental math.",
      inputSchema: z.object({ expression: z.string().max(500) }),
      execute: async ({ expression }) => {
        try {
          return { expression, result: calculate(expression) };
        } catch (err) {
          return { error: err instanceof Error ? err.message : "Invalid expression" };
        }
      },
    }),
    get_current_datetime: tool({
      description: "Get the current date, time and weekday, optionally in an IANA timezone (e.g. Asia/Dhaka).",
      inputSchema: z.object({ timezone: z.string().max(64).optional() }),
      execute: async ({ timezone }) => currentDateTime(timezone),
    }),
    get_device_info: tool({
      description: "Information about the server and the user's current device (OS, memory, screen, battery) and the AI provider in use. No secrets.",
      inputSchema: z.object({}),
      execute: async () => deviceInfo(ctx.provider ?? { name: "unknown", model: "unknown" }, ctx.clientDevice),
    }),
    read_inbox: tool({
      description:
        "Read items the user sent to JARVIS from their other devices (clipboard text, links, shared files). Use for 'what did I send from my phone?'.",
      inputSchema: z.object({ limit: z.number().min(1).max(20).default(10) }),
      execute: async ({ limit }) => ({ items: await readInbox(limit) }),
    }),
    send_email: tool({
      description:
        "Send an email from the user's Gmail. The user must approve the exact message in the chat before it is sent. Prefer create_email_draft unless the user explicitly asks to send.",
      inputSchema: z.object({ to: z.string(), subject: z.string(), body: z.string() }),
      execute: async ({ to, subject, body }) => {
        await requireGmail();
        return sendEmail({ to, subject, body });
      },
    }),
    make_film: tool({
      description:
        "Make a short multi-scene film (2–6 scenes) from an idea: writes a storyboard and generates one video clip per scene with the configured video model. Spends provider credits; requires user approval. Reply with a link to the returned filmUrl.",
      inputSchema: z.object({
        idea: z.string().describe("What the film is about."),
        scenes: z.number().min(2).max(6).optional(),
      }),
      execute: async ({ idea, scenes }) => {
        const s = await getSettings();
        const vm = s.videoModel;
        if (!vm && !(await import("@/lib/providers").then((m) => m.getActiveProvider())).videoModel) {
          return { error: "No video model configured. Set one in Settings → Providers first." };
        }
        const board = await writeStoryboard(idea, scenes, await getChatModel());
        const film = await createFilm(idea, board);
        after(() => renderFilm(film.id).catch((e) => console.error("[film] render failed:", e)));
        return { filmUrl: `/api/films/${film.id}`, scenes: board.map((b) => b.prompt), note: "Clips render in the background (1–5 min each)." };
      },
    }),
    get_news: tool({
      description: "Fetch the latest news headlines from the user's RSS feeds.",
      inputSchema: z.object({
        count: z.number().min(1).max(20).default(10),
      }),
      execute: async ({ count }) => {
        const settings = await getSettings();
        const items = await fetchFeeds(settings.rssFeeds, count);
        if (!items.length) return { error: "No headlines available right now." };
        return { items };
      },
    }),
    web_search: tool({
      description: "Search the web. Use for current facts, prices, events, people, news.",
      inputSchema: z.object({
        query: z.string().describe("The search query."),
      }),
      execute: async ({ query }) => {
        const keyed =
          settings.searchProvider !== "ddg" && settings.searchApiKey
            ? { provider: settings.searchProvider, apiKey: settings.searchApiKey }
            : null;
        const results = await webSearch(query, 8, keyed);
        if (!results.length) return { error: "No results found." };
        return { results };
      },
    }),
    read_web_page: tool({
      description: "Read the text content of a web page.",
      inputSchema: z.object({ url: z.string().url() }),
      execute: async ({ url }) => ({ content: await fetchPageText(url) }),
    }),
    browser_control: tool({
      description:
        "Drive a real web browser on the host machine through a multi-step task: navigate, click, type, scroll, and read the resulting pages. Use this when a page needs interaction, login-gated flows the user approved, or JS-heavy rendering that read_web_page cannot handle. Keep instructions concrete and self-contained. Sensitive actions (checkout, pay, delete, password fields) pause for user approval in the Browser view.",
      inputSchema: z.object({
        instruction: z
          .string()
          .min(1)
          .max(2000)
          .describe("What to accomplish in the browser, e.g. 'open google and search for weather in London'."),
      }),
      execute: async ({ instruction }) => {
        const sessions = await listBrowserSessions();
        const session =
          sessions.find((s) => s.name === CHAT_BROWSER_SESSION_NAME) ??
          (await createBrowserSession({ name: CHAT_BROWSER_SESSION_NAME }));
        let finalText = "";
        let pending = false;
        for await (const ev of streamBrowserTurn({ sessionId: session.id, prompt: instruction })) {
          if (ev.type === "text") finalText = ev.text;
          else if (ev.type === "error") return { error: ev.message };
          else if (ev.type === "approval-required" || ev.type === "human-required") pending = true;
        }
        const rec = await getBrowserSession(session.id);
        const needsApproval = pending || Boolean(rec?.pendingAction);
        return {
          result: finalText || rec?.lastError || "Done.",
          url: rec?.currentUrl ?? undefined,
          title: rec?.pageTitle ?? undefined,
          ...(needsApproval
            ? {
                needsApproval: true,
                note: "An action is waiting for your approval — open the Browser view (/#/browser) to approve or deny it.",
              }
            : {}),
        };
      },
    }),
    get_weather: tool({
      description:
        "Current weather + today's high/low and rain chance for a city. Uses the user's saved location when no city is given.",
      inputSchema: z.object({
        city: z.string().optional().describe("City name. Omit to use the saved location."),
      }),
      execute: async ({ city }) => getWeather(city),
    }),
    list_calendar_events: tool({
      description:
        "List the user's upcoming Google Calendar events. Use for 'what's on my calendar/schedule' questions.",
      inputSchema: z.object({
        days: z.number().min(1).max(30).default(7).describe("How many days ahead."),
      }),
      execute: async ({ days }) => ({ events: await listCalendarEvents(days) }),
    }),
    search_calendar_events: tool({
      description: "Search Google Calendar events by text within a window.",
      inputSchema: z.object({
        query: z.string(),
        days: z.number().min(1).max(90).default(30),
      }),
      execute: async ({ query, days }) => ({ events: await searchCalendarEvents(query, days) }),
    }),
    create_calendar_event: tool({
      description:
        "Create a Google Calendar event. Confirm title and time with the user first.",
      inputSchema: z.object({
        title: z.string(),
        startAt: z.string().describe("ISO 8601 start datetime."),
        durationMinutes: z.number().min(5).max(480).default(30),
        notes: z.string().optional(),
      }),
      execute: async (input) => createCalendarEvent(input),
    }),
    list_tasks: tool({
      description: "List the user's open Google Tasks.",
      inputSchema: z.object({ maxResults: z.number().min(1).max(50).default(20) }),
      execute: async ({ maxResults }) => ({ tasks: await listTasks(maxResults) }),
    }),
    add_task: tool({
      description: "Add a task to the user's Google Tasks list.",
      inputSchema: z.object({
        title: z.string(),
        dueAt: z.string().optional().describe("ISO 8601 due datetime."),
        notes: z.string().optional(),
      }),
      execute: async (input) => addTask(input),
    }),
    search_documents: tool({
      description:
        "Search the user's uploaded documents and indexed email (PDFs, notes, synced Gmail) for relevant passages. Use when the user asks about their documents, their email history (after syncing), or something likely covered by them.",
      inputSchema: z.object({
        query: z.string(),
        k: z.number().min(1).max(10).default(5),
      }),
      execute: async ({ query, k }) => ({ results: await searchDocuments(query, k, ctx.projectId ?? null) }),
    }),
    add_note: tool({
      description: "Save a note by title and optional body.",
      inputSchema: z.object({ title: z.string(), body: z.string().default("") }),
      execute: async ({ title, body }) => addNote({ title, body }),
    }),
    search_notes: tool({
      description: "Search the user's saved notes.",
      inputSchema: z.object({ query: z.string().optional() }),
      execute: async ({ query }) => searchNotes(query),
    }),
    add_todo: tool({
      description: "Add an item to the user's to-do list.",
      inputSchema: z.object({ text: z.string() }),
      execute: async ({ text }) => addTodo(text),
    }),
    complete_todo: tool({
      description: "Mark a to-do as done by its numeric id.",
      inputSchema: z.object({ id: z.number() }),
      execute: async ({ id }) => completeTodo(id),
    }),
    list_todos: tool({
      description: "List the user's open and completed todos.",
      inputSchema: z.object({}),
      execute: async () => listTodos(),
    }),
    add_event: tool({
      description: "Add a calendar event. startAt must be ISO 8601 (e.g. 2027-01-15T18:00).",
      inputSchema: z.object({
        title: z.string(),
        startAt: z.string(),
        notes: z.string().default(""),
      }),
      execute: async ({ title, startAt, notes }) => addEvent({ title, startAt, notes }),
    }),
    list_events: tool({
      description: "List upcoming and past calendar events.",
      inputSchema: z.object({}),
      execute: async () => listEvents(),
    }),
    list_recent_emails: tool({
      description: "List recent inbox emails (sender, subject, snippet).",
      inputSchema: z.object({ count: z.number().min(1).max(25).default(10) }),
      execute: async ({ count }) => {
        await requireGmail();
        return listRecentEmails(count);
      },
    }),
    read_email: tool({
      description: "Read the full text of one email by its Gmail message id.",
      inputSchema: z.object({ id: z.string() }),
      execute: async ({ id }) => {
        await requireGmail();
        return { content: await readEmail(id) };
      },
    }),
    create_email_draft: tool({
      description: "Create an email draft in the user's Gmail Drafts folder (never sends).",
      inputSchema: z.object({
        to: z.string(),
        subject: z.string(),
        body: z.string(),
      }),
      execute: async ({ to, subject, body }) => {
        await requireGmail();
        return createDraft({ to, subject, body });
      },
    }),
    sync_email_history: tool({
      description:
        "Index the user's recent Gmail into the searchable document store. Use once before searching emails, or when the user asks to sync/index their email. Emails already indexed are skipped.",
      inputSchema: z.object({ count: z.number().min(10).max(200).default(100) }),
      execute: async ({ count }) => {
        await requireGmail();
        try {
          return await syncEmailHistory(count);
        } catch (err) {
          return { error: err instanceof Error ? err.message : "Email sync failed" };
        }
      },
    }),
    make_quiz: tool({
      description:
        "Generate an interactive multiple-choice quiz the user can play in the app. Use when the user asks for a quiz or to test their knowledge.",
      inputSchema: z.object({
        topic: z.string().describe("What the quiz is about."),
        count: z.number().min(1).max(10).default(5),
        difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
      }),
      execute: async ({ topic, count, difficulty }) => {
        const quiz: Quiz = await generateQuiz(topic, count, difficulty, await getChatModel());
        return { quiz };
      },
    }),
    remember: tool({
      description:
        "Save a lasting memory about the user (preferences, facts, context worth recalling in future chats). Use whenever the user shares something durable about themselves or asks you to remember something.",
      inputSchema: z.object({ content: z.string().describe("The fact to remember, one sentence.") }),
      execute: async ({ content }) => rememberMemory(content, "agent", ctx.memoryPersonaId ?? null),
    }),
    set_reminder: tool({
      description:
        "Set a one-shot reminder for the user. At the due time JARVIS pushes a notification and posts the reminder into the chat. Use for 'remind me at 5pm to…' style requests.",
      inputSchema: z.object({
        text: z.string().describe("What to remind the user about."),
        dueAt: z.string().describe("ISO 8601 datetime (with timezone offset if the user gave one)."),
      }),
      execute: async ({ text, dueAt }) => {
        const when = new Date(dueAt);
        if (Number.isNaN(when.getTime())) return { error: `Invalid time: ${dueAt}` };
        const r = await addReminder(text, when);
        return { set: r.text, dueAt: r.dueAt };
      },
    }),
    create_schedule: tool({
      description:
        "Create a recurring scheduled agent (cron, UTC) that runs autonomously and posts reports into the chat. Use when the user asks for something to happen repeatedly, e.g. 'every morning summarize my emails'. Confirm the schedule with the user first if it is ambiguous.",
      inputSchema: z.object({
        name: z.string().describe("Short name, e.g. 'Morning email summary'."),
        kind: z.enum(["digest", "monitor"]).describe("digest = full briefing; monitor = report only changes."),
        cron: z.string().describe("5-field cron expression, UTC."),
        prompt: z.string().optional().describe("Extra instructions for what the agent should focus on."),
      }),
      execute: async ({ name, kind, cron, prompt }) => {
        try {
          return await createScheduledTask({ name, kind, cron, prompt });
        } catch (err) {
          return { error: err instanceof Error ? err.message : "Failed to create schedule" };
        }
      },
    }),
    generate_image: tool({
      description:
        "Generate an image from a text description. The image is stored and rendered in the chat. ALWAYS reply with a markdown image referencing the returned imageUrl after generating, e.g. ![description](imageUrl).",
      inputSchema: z.object({
        prompt: z.string().describe("Description of the image to create."),
        size: z.string().optional().describe("Pixel size for programmatic art (e.g. 512); in model mode it is forwarded to the provider's /images/generations endpoint (e.g. 1024x1024)."),
        style: z
          .enum(Object.keys(STYLE_PRESETS) as [string, ...string[]])
          .optional()
          .describe("Optional style preset."),
      }),
      execute: async ({ prompt, size, style }) => {
        if (settings.imageSafety) {
          const check = checkImagePrompt(prompt);
          if (!check.ok) return { error: check.reason };
        }
        let finalPrompt = prompt;
        if (settings.imageMode === "model" && settings.imageEnhance) finalPrompt = await enhanceImagePrompt(prompt, style);
        finalPrompt = applyStyle(finalPrompt, style);
        const img = await generateAndStoreImage(finalPrompt, size ?? "512");
        return { imageUrl: img.url, mode: img.mode, prompt: finalPrompt };
      },
    }),
    generate_video: tool({
      description:
        "Generate a short video clip from a text description (requires a video model configured in Settings). Generation takes 1-5 minutes. The clip is stored and rendered inline in the chat. ALWAYS reply with a markdown link referencing the returned videoUrl after generating, e.g. [video description](videoUrl).",
      inputSchema: z.object({
        prompt: z
          .string()
          .describe("Description of the scene. Camera movement, lighting and subject motion improve results."),
        seconds: z
          .enum(["4", "8", "12"])
          .optional()
          .describe("Clip length in seconds (default 4). Providers restrict which lengths are valid."),
        size: z
          .string()
          .optional()
          .describe('Resolution as WIDTHxHEIGHT (e.g. "1280x720"). Omit for the provider default.'),
      }),
      execute: async ({ prompt, seconds, size }) => {
        try {
          const video = await generateAndStoreVideo(prompt, seconds ?? "4", size);
          return { videoUrl: video.url, seconds: video.seconds, model: video.model };
        } catch (err) {
          return { error: err instanceof Error ? err.message : "Video generation failed" };
        }
      },
    }),
    check_video: tool({
      description:
        "Check on previously requested video generations that were still running. Call this when the user asks about a video they asked for earlier, or right after generate_video reported it was still running.",
      inputSchema: z.object({}),
      execute: async () => {
        try {
          return await checkPendingVideos();
        } catch (err) {
          return { error: err instanceof Error ? err.message : "Video check failed" };
        }
      },
    }),
    search_history: tool({
      description:
        "Search the user's past conversations. Use when the user asks about something discussed before ('what did I ask about X?').",
      inputSchema: z.object({
        query: z.string(),
        limit: z.number().min(1).max(20).default(10),
      }),
      execute: async ({ query, limit }) => ({ results: await searchHistory(query, limit) }),
    }),
    search_memory: tool({
      description: "Search the user's long-term memories.",
      inputSchema: z.object({ query: z.string().optional().describe("Blank lists recent memories.") }),
      execute: async ({ query }) => ({ memories: await searchMemories(query, ctx.memoryPersonaId ?? null) }),
    }),
    ...(settings.codeExecution
      ? {
          run_code: tool({
            description:
              "Execute sandboxed JavaScript (Node.js) to compute, transform or analyze data. Always print results with console.log(). Limits: pure JS computation only (no filesystem, network, child processes, or npm packages), 10 s timeout, capped output. Use only when the user asks for a calculation or code task.",
            inputSchema: z.object({ code: z.string().max(20_000).describe("JavaScript source to run.") }),
            execute: async ({ code }) => {
              try {
                // Prefer isolated Vercel Sandbox microVM when configured; fall back locally.
                const { runSandboxedCode } = await import("@/lib/coding-agent");
                const remote = await runSandboxedCode(code);
                if (remote.sandboxed) {
                  return remote.error ? { error: remote.error } : { output: remote.output ?? "(no output)" };
                }
                // Defense in depth (local fallback):
                // 1) A node:module register() resolve hook (--import, files in
                //    the OS temp dir) denies network (node:http/https/net/tls/
                //    dgram/http2/dns/undici, http(s) URLs) and child-process
                //    imports, dynamic import() included — the raw-socket
                //    escape the prelude never covered.
                // 2) Prelude undefines global fetch/WebSocket and neutralizes
                //    the process.getBuiltinModule escape.
                // 3) Node >= 22 --permission denies fs read/write and
                //    child_process; --allow-worker is required for the hook
                //    loader thread itself (worker imports stay hook-blocked)
                //    and --allow-fs-read is scoped to the hook directory.
                // 4) Bare env keeps DB URLs, tokens, and OAuth secrets out of reach.
                const major = Number.parseInt(process.versions.node.split(".")[0] ?? "0", 10);
                const prelude =
                  "Object.defineProperties(globalThis,{fetch:{value:undefined},WebSocket:{value:undefined}});\n" +
                  'Object.defineProperty(process,"getBuiltinModule",{value:undefined});\n';
                // Fail closed: without the hooks this would be a bare Node
                // process with full network access.
                const registerPath = await prepareNetworkDenyHooks();
                if (!registerPath) {
                  return { error: "Local code execution is unavailable (could not prepare network isolation)." };
                }
                const args = [
                  "--import",
                  pathToFileURL(registerPath).href,
                  ...(major >= 22
                    ? ["--permission", "--allow-worker", `--allow-fs-read=${path.dirname(registerPath)}`]
                    : []),
                  "--input-type=module",
                  "-e",
                  prelude + code,
                ];
                try {
                  const { stdout } = await execFileAsync(process.execPath, args, {
                    timeout: 10_000,
                    maxBuffer: 1024 * 1024,
                    env: { PATH: process.env.PATH ?? "", NODE_ENV: "production" },
                    windowsHide: true,
                  });
                  return { output: stdout.trim() || "(no output)" };
                } finally {
                  // The child has exited by the time execFile settles; drop
                  // this run's private hook dir so tmp does not grow forever.
                  await rm(path.dirname(registerPath), { recursive: true, force: true }).catch(() => {});
                }
              } catch (err) {
                const e = err as { stdout?: string; stderr?: string; message?: string; killed?: boolean };
                if (e.killed) return { error: "Execution timed out after 10 seconds." };
                return { error: (e.stderr || e.message || "Execution failed.").slice(0, 1000) };
              }
            },
          }),
        }
      : {}),
    ...Object.fromEntries(
      // Slugified skill names can collide ("Code Review" vs "code_review");
      // Object.fromEntries over a plain list would silently drop the
      // duplicate, leaving that skill unreachable. Suffix collisions instead.
      await (async () => {
        const seen = new Map<string, number>();
        return (await loadEnabledSkills()).map((skill) => {
          const base = skillToolName(skill.name);
          const n = seen.get(base) ?? 0;
          seen.set(base, n + 1);
          return [
            n === 0 ? base : `${base}_${n + 1}`,
            tool({
              description: `Skill: ${skill.name}. ${skill.description}`,
              inputSchema: z.object({
                request: z.string().optional().describe("What the user asked for, for context."),
              }),
              execute: async () => ({
                instructions: `Follow this skill playbook to handle the user's request:\n\n${skill.instructions}`,
              }),
            }),
          ] as const;
        });
      })(),
    ),
    ...mcp.tools,
  };
  if (ctx.noApprovalUi) for (const name of gated) delete (tools as Record<string, unknown>)[name];
  return { tools, gated: ctx.noApprovalUi ? new Set<string>() : gated, closeMcp: mcp.close };
}

export type JarvisTools = ReturnType<typeof createJarvisTools>;

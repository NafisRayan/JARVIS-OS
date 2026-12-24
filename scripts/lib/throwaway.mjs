// The UI scripts write settings, chats and to-dos. This refuses to run unless
// the server clearly uses a throwaway database: embedded (never a hosted
// Postgres), with tables, and either completely empty or already marked by these
// scripts. The everyday local database is embedded too, so any row counts.
const MARK = "ui-check database (safe to delete)";

export async function requireThrowawayDb(request, baseUrl) {
  const get = async (path) => {
    const res = await request.get(baseUrl + path);
    if (!res.ok()) throw new Error(`${path} answered ${res.status()}. Create the tables first: LOCAL_DB_PATH=<dir> DATABASE_URL= npx drizzle-kit push --force`);
    return res.json();
  };
  const { runtime } = await get("/api/diagnostics");
  if (runtime?.db !== "pglite") throw new Error(`refusing to run: the server uses ${runtime?.db}, not a throwaway embedded database`);
  const [{ notes }, { tables }, { providers }, settings] = await Promise.all(["/api/data/notes", "/api/storage", "/api/providers", "/api/settings"].map(get));
  if (notes.some((n) => n.title === MARK)) return;
  const used = tables.filter((t) => t.rows > 0).map((t) => `${t.table} (${t.rows})`);
  // Tables /api/storage does not count.
  const lists = [["todos"], ["memories"], ["reminders"], ["events"], ["automations", "rules"], ["projects", "projects", "/api/projects"]];
  await Promise.all(
    lists.map(async ([name, key = name, path = `/api/data/${name}`]) => {
      const rows = (await get(path))[key];
      if (!Array.isArray(rows)) throw new Error(`refusing to run: ${path} has no "${key}" list, so the database cannot be checked`);
      if (rows.length) used.push(name);
    }),
  );
  if (notes.length) used.push("notes");
  if (providers.length) used.push("providers");
  if (settings.apiKeySet || settings.baseUrl) used.push("settings");
  if (used.length) throw new Error(`refusing to run: this database already holds ${[...new Set(used)].join(", ")}. Point LOCAL_DB_PATH at a new directory`);
  const res = await request.post(`${baseUrl}/api/data/notes`, { data: { title: MARK, body: "Created by scripts/ui-*.mjs" }, headers: { origin: baseUrl } });
  if (!res.ok()) throw new Error(`could not mark the database (${res.status()})`);
}

/** Sign in, then check the database before anything is written. */
export async function signIn(request, baseUrl) {
  const res = await request.post(`${baseUrl}/api/auth`, { data: { passphrase: process.env.PARITY_PASSPHRASE }, headers: { origin: baseUrl } });
  if (!res.ok()) throw new Error(`login failed (${res.status()}); set PARITY_PASSPHRASE`);
  await requireThrowawayDb(request, baseUrl);
}

/** Text whose tops or tails (g, p, y) are cut by a box that hides its overflow.
 * Boxes that scroll or clamp to a number of lines hide text on purpose. */
export function clippedText(page) {
  return page.evaluate(() => {
    const found = new Set();
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode()); ) {
      const el = n.parentElement;
      if (!n.data.trim() || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest("[inert],.sr-only,#view-tools")) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const text = range.getClientRects()[0];
      if (!text) continue;
      for (let box = el, depth = 0; box && depth < 3; box = box.parentElement, depth++) {
        const cs = getComputedStyle(box);
        if (/auto|scroll/.test(cs.overflowY)) break;
        if (!/hidden|clip/.test(cs.overflowY)) continue;
        const r = box.getBoundingClientRect();
        if (r.height > 2 && (text.top < r.top - 1 || (text.bottom > r.bottom + 1 && text.top < r.bottom))) found.add(`"${n.data.trim().slice(0, 40)}"`);
        break;
      }
    }
    return [...found];
  });
}

/** Collects what a user would call broken: page errors, console errors and
 * API calls that fail on the server. */
export function watchProblems(page, report) {
  page.on("pageerror", (e) => report(e.message));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && report(`console ${m.text().slice(0, 300)}`));
  page.on("response", (r) => {
    const url = new URL(r.url());
    if (r.status() >= 500 && url.pathname.startsWith("/api/")) report(`${r.request().method()} ${url.pathname} answered ${r.status()}`);
  });
}

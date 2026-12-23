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

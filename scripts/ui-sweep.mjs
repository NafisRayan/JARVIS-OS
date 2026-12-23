// Screenshots every /os and /basic view (desktop + mobile, dark + light) and
// fails on page errors, failing API calls, error notices or horizontal
// overflow. Seeds sample data, so it refuses any database that isn't throwaway.
//
//   PARITY_PASSPHRASE=... node scripts/ui-sweep.mjs <baseUrl> <outDir>
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { signIn, watchProblems } from "./lib/throwaway.mjs";

const [baseUrl, outDir] = process.argv.slice(2);
if (!baseUrl || !outDir) throw new Error("usage: ui-sweep.mjs <baseUrl> <outDir>");
mkdirSync(outDir, { recursive: true });

const PAGES = {
  "os-chat": "/os#/chat", "os-data": "/os#/data", "os-settings": "/os#/settings", "os-code": "/os#/code", "os-browser": "/os#/browser",
  "basic-chat": "/basic", "basic-data": "/basic/data", "basic-settings": "/basic/settings", "basic-code": "/basic/code", "basic-browser": "/basic/browser",
  "not-found": "/nope",
};
const SIZES = { desktop: [1440, 900], mobile: [390, 844] };
const problems = [];
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? "msedge" });

// Seed once, then run both sizes side by side. Themes go one after the other:
// the theme is a server-side setting.
{
  const ctx = await browser.newContext();
  await signIn(ctx.request, baseUrl);
  const post = async (url, data) => {
    const res = await ctx.request.post(baseUrl + url, { data, headers: { origin: baseUrl } });
    if (!res.ok()) throw new Error(`seeding ${url} failed (${res.status()})`);
  };
  await post("/api/setup", { picks: [], done: true });
  await post("/api/data/todos", { text: "Buy milk" });
  await post("/api/data/todos", { text: "A deliberately long to-do that has to wrap on a phone without pushing the delete button off the row" });
  await post("/api/data/memories", { content: "Prefers short answers" });
  await ctx.close();
}

for (const theme of ["dark", "light"]) {
  await Promise.all(Object.entries(SIZES).map(async ([size, [width, height]]) => {
    const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block" });
    const page = await ctx.newPage();
    let at = "login";
    watchProblems(page, (text) => problems.push(`${size}/${theme}/${at}: ${text}`));
    await ctx.addInitScript((t) => { if (location.protocol.startsWith("http")) localStorage.setItem("jarvis-theme", t); }, theme);
    await page.goto(`${baseUrl}/login`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(outDir, `${size}-${theme}-login.png`) });
    await signIn(ctx.request, baseUrl);
    await ctx.request.put(`${baseUrl}/api/settings`, { data: { theme }, headers: { origin: baseUrl } });
    for (const [name, url] of Object.entries(PAGES)) {
      at = name;
      await page.goto("about:blank");
      await page.goto(baseUrl + url, { waitUntil: "load" });
      await page.waitForTimeout(2000);
      await page.screenshot({ path: join(outDir, `${size}-${theme}-${name}.png`) });
      const over = await page.evaluate(() => {
        const w = document.documentElement.clientWidth;
        const clipped = (el) => { for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return p.getBoundingClientRect().right <= w + 1; return false; };
        return [...document.querySelectorAll("button,input,textarea,a,h1,h2,p,[data-slot=card]")]
          .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest("[inert]") && !el.classList.contains("sr-only") && el.getBoundingClientRect().right > w + 1 && !clipped(el))
          .slice(0, 3).map((el) => `${el.tagName} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").slice(0, 40)}"`);
      });
      const broken = await page.getByText(/failed to load|storage is offline/i).filter({ visible: true }).count();
      if (broken) problems.push(`${size}/${theme}/${name}: shows a load failure`);
      if (over.length) problems.push(`${size}/${theme}/${name}: overflows ${over.join(", ")}`);
    }
    await ctx.close();
  }));
}
await browser.close();
console.log(problems.length ? [...new Set(problems)].join("\n") : "no problems");
process.exitCode = problems.length ? 1 : 0;

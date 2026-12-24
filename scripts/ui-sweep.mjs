// Screenshots every view (desktop, tablet + mobile) and
// fails on page errors, failing API calls, error notices, clipped text or
// horizontal overflow. Seeds sample data, so it refuses any database that isn't throwaway.
//
//   PARITY_PASSPHRASE=... node scripts/ui-sweep.mjs <baseUrl> <outDir>
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { clippedText, signIn, watchProblems } from "./lib/throwaway.mjs";

const [baseUrl, outDir] = process.argv.slice(2);
if (!baseUrl || !outDir) throw new Error("usage: ui-sweep.mjs <baseUrl> <outDir>");
mkdirSync(outDir, { recursive: true });

const PAGES = {
  chat: "/#/chat", tools: "/#/tools", data: "/#/data", settings: "/#/settings", code: "/#/code", browser: "/#/browser",
  "old-link": "/basic/settings",
  "not-found": "/nope",
};
const SIZES = { desktop: [1440, 900], tablet: [820, 1180], mobile: [390, 844] };
const problems = [];
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? "msedge" });

// Seed once, then run every size side by side. 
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
await Promise.all(Object.entries(SIZES).map(async ([size, [width, height]]) => {
    const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block" });
    const page = await ctx.newPage();
    let at = "login";
    watchProblems(page, (text) => problems.push(`${size}/${at}: ${text}`));
    await page.goto(`${baseUrl}/login`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(outDir, `${size}-login.png`) });
    await signIn(ctx.request, baseUrl);
    for (const [name, url] of Object.entries(PAGES)) {
      at = name;
      await page.goto("about:blank");
      await page.goto(baseUrl + url, { waitUntil: "load" });
      await page.waitForTimeout(2000);
      await page.screenshot({ path: join(outDir, `${size}-${name}.png`) });
      const over = await page.evaluate(() => {
        const w = document.documentElement.clientWidth;
        const clipped = (el) => { for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return p.getBoundingClientRect().right <= w + 1; return false; };
        return [...document.querySelectorAll("button,input,textarea,a,h1,h2,p,[data-slot=card]")]
          .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest("[inert]") && !el.classList.contains("sr-only") && el.getBoundingClientRect().right > w + 1 && !clipped(el))
          .slice(0, 3).map((el) => `${el.tagName} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").slice(0, 40)}"`);
      });
      const broken = await page.getByText(/failed to load|storage is offline/i).filter({ visible: true }).count();
      if (broken) problems.push(`${size}/${name}: shows a load failure`);
      const cut = await clippedText(page);
      if (cut.length) problems.push(`${size}/${name}: cuts off ${cut.join(", ")}`);
      if (over.length) problems.push(`${size}/${name}: overflows ${over.join(", ")}`);
    }
    await ctx.close();
  }));
await browser.close();
console.log(problems.length ? [...new Set(problems)].join("\n") : "no problems");
process.exitCode = problems.length ? 1 : 0;

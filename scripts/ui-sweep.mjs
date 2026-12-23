// Screenshots every /os and /basic view (desktop + mobile, dark + light) and
// fails on page errors or horizontal overflow. Run only against a server with
// a throwaway database: it seeds sample data.
//
//   PARITY_PASSPHRASE=... node scripts/ui-sweep.mjs <baseUrl> <outDir>
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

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

for (const [size, [width, height]] of Object.entries(SIZES)) {
  for (const theme of ["dark", "light"]) {
    const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block" });
    const page = await ctx.newPage();
    let at = "login";
    page.on("pageerror", (e) => problems.push(`${size}/${theme}/${at}: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && problems.push(`${size}/${theme}/${at}: console ${m.text().slice(0, 300)}`));
    await ctx.addInitScript((t) => { if (location.protocol.startsWith("http")) localStorage.setItem("jarvis-theme", t); }, theme);
    await page.goto(`${baseUrl}/login`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(outDir, `${size}-${theme}-login.png`) });
    const post = (url, data) => ctx.request.post(baseUrl + url, { data, headers: { origin: baseUrl } });
    if (!(await post("/api/auth", { passphrase: process.env.PARITY_PASSPHRASE })).ok()) throw new Error("login failed");
    await ctx.request.put(`${baseUrl}/api/settings`, { data: { theme }, headers: { origin: baseUrl } });
    if (size === "desktop" && theme === "dark") {
      await post("/api/setup", { picks: [], done: true });
      await post("/api/data/todos", { text: "Buy milk" });
      await post("/api/data/todos", { text: "A deliberately long to-do that has to wrap on a phone without pushing the delete button off the row" });
      await post("/api/data/notes", { title: "Standup", body: "Ship the new UI" });
      await post("/api/data/memories", { content: "Prefers short answers" });
    }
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
      if (over.length) problems.push(`${size}/${theme}/${name}: overflows ${over.join(", ")}`);
    }
    await ctx.close();
  }
}
await browser.close();
console.log(problems.length ? [...new Set(problems)].join("\n") : "no problems");
process.exitCode = problems.length ? 1 : 0;

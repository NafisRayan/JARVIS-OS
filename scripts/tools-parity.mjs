// Visual contract for /os#/tools. Captures every rendered element's computed
// styles + geometry, plus list-view screenshots, across viewports and states.
//
//   node scripts/tools-parity.mjs capture <baseUrl> <outDir>
//   node scripts/tools-parity.mjs compare <baselineDir> <candidateDir>
//
// The server must run with a throwaway database. The passphrase is read from
// PARITY_PASSPHRASE; PARITY_THEME is dark (default) or light. BROWSER_CHANNEL defaults to msedge.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { signIn } from "./lib/throwaway.mjs";

const VIEWPORTS = { desktop: [1440, 900], laptop: [1024, 768], tablet: [768, 1024], mobile: [390, 844] };
const [mode, a, b] = process.argv.slice(2);

/** Runs in the page: snapshot the Tools chrome, skipping canvas pixels. */
function snapshot() {
  const roots = ["header", '[aria-label="All tools"]', '[aria-label="Tools layout"]', 'nav[aria-label="Views"]', "#view-tools"];
  const out = [];
  // Pin endless animations (equalizer bars) to one frame.
  for (const an of document.getAnimations()) if (an.effect?.getTiming().iterations === Infinity) { an.pause(); an.currentTime = 0; }
  const read = (el, pseudo) => {
    const cs = getComputedStyle(el, pseudo);
    if (pseudo && pseudo !== "::placeholder" && (cs.content === "none" || cs.content === "normal")) return null;
    const style = {};
    for (const p of cs) if (!p.startsWith("--")) style[p] = cs.getPropertyValue(p);
    // `0.25s, 0.25s` and `0.25s` mean the same for a list of transitions.
    for (const k of ["transition-behavior", "transition-delay", "transition-duration", "transition-timing-function"]) {
      const parts = (style[k] ?? "").split(/,\s*(?![^(]*\))/);
      if (new Set(parts).size === 1) style[k] = parts[0];
    }
    // Colours of borders/outlines that paint nothing are not visible.
    for (const s of ["top", "right", "bottom", "left"]) if (style[`border-${s}-width`] === "0px") delete style[`border-${s}-color`];
    for (const s of ["block-start", "block-end", "inline-start", "inline-end"]) if (style[`border-${s}-width`] === "0px") delete style[`border-${s}-color`];
    if (style["outline-style"] === "none") for (const k of ["outline-color", "outline-width", "outline-offset"]) delete style[k];
    return style;
  };
  for (const root of roots) {
    const top = document.querySelector(root);
    if (!top) { out.push({ id: `${root} MISSING` }); continue; }
    [top, ...top.querySelectorAll("*")].forEach((el, i) => {
      if (el.tagName === "CANVAS") return;
      const r = el.getBoundingClientRect();
      const id = `${root}[${i}] ${el.tagName} ${el.getAttribute("aria-label") ?? (el.children.length ? "" : (el.textContent ?? "").slice(0, 30))}`;
      const px = (n) => Math.round(n * 100) / 100;
      out.push({ id, rect: [px(r.x), px(r.y), px(r.width), px(r.height)], style: read(el) });
      for (const p of ["::before", "::after", ...(el.tagName === "INPUT" ? ["::placeholder"] : [])]) {
        const style = read(el, p);
        if (style) out.push({ id: `${id} ${p}`, style });
      }
    });
  }
  return out;
}

async function capture(baseUrl, outDir) {
  mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? "msedge" });
  const first = await browser.newContext();
  await signIn(first.request, baseUrl); // checks and marks the database once
  await first.close();
  await Promise.all(Object.entries(VIEWPORTS).map(async ([name, [width, height]]) => {
    const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block" });
    await signIn(ctx.request, baseUrl);
    // Finish first-run setup so the wizard never covers the page.
    await ctx.request.post(`${baseUrl}/api/setup`, { data: { picks: [], done: true }, headers: { origin: baseUrl } });
    const theme = process.env.PARITY_THEME ?? "dark";
    await ctx.request.put(`${baseUrl}/api/settings`, { data: { theme }, headers: { origin: baseUrl } });
    await ctx.addInitScript((t) => localStorage.setItem("jarvis-theme", t), theme);
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date("2026-01-01T12:00:00Z"));
    await page.goto(`${baseUrl}/os#/tools`, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForSelector('[aria-label="Search tools"]', { state: "attached" });
    // "LOADING TILES" must be gone; on a busy machine that takes a while.
    await page.locator("#view-tools [role=status]").waitFor({ state: "detached", timeout: 60000 });
    await page.waitForTimeout(2500);
    const save = async (state, shot = false) => {
      await page.waitForTimeout(900);
      writeFileSync(join(outDir, `${name}.${state}.json`), JSON.stringify(await page.evaluate(snapshot)));
      if (shot) await page.screenshot({ path: join(outDir, `${name}.${state}.png`), animations: "disabled", caret: "hide" });
    };
    const away = () => page.mouse.move(width / 2, 3);
    const hoverFocus = async (key, sel) => {
      const el = page.locator(sel).first();
      if (!(await el.isVisible())) return;
      await el.hover();
      await save(`hover-${key}`, key.startsWith("list-"));
      await away();
      await page.keyboard.press("Shift"); // keyboard modality, so focus is :focus-visible
      await el.focus();
      await save(`focus-${key}`, key.startsWith("list-"));
      await el.evaluate((n) => n.blur());
    };
    await away();
    await save("grid");
    await hoverFocus("home", 'header a[aria-label="JARVIS home"]');
    await hoverFocus("sound", "header button[aria-pressed]");
    await hoverFocus("data", 'header a[href="#/data"]');
    await hoverFocus("talk", "header button:not([aria-pressed])");
    await hoverFocus("nav", 'nav[aria-label="Views"] a[href="#/chat"]');
    await hoverFocus("toggle", '[aria-label="List view"]');
    await page.locator('[aria-label="List view"]').click();
    await away();
    await save("list", true);
    await hoverFocus("list-close", '[aria-label="Close tools list"]');
    await hoverFocus("list-row", '[aria-label="All tools"] li button');
    await hoverFocus("list-search", '[aria-label="Search tools"]');
    await page.locator('[aria-label="Search tools"]').fill("web");
    await save("search", true);
    await page.locator('[aria-label="Search tools"]').fill("zzzz");
    await save("search-empty", true);
    await ctx.close();
  }));
  await browser.close();
  console.log(`captured ${readdirSync(outDir).length} files in ${outDir}`);
}

function compare(baseDir, nextDir) {
  let diffs = 0;
  let nodes = 0;
  const files = readdirSync(baseDir);
  if (!files.length) throw new Error("empty baseline");
  const seen = new Map();
  for (const f of files) {
    const A = readFileSync(join(baseDir, f));
    const B = readFileSync(join(nextDir, f));
    if (f.endsWith(".png")) {
      if (!A.equals(B)) { diffs++; console.log(`PIXELS ${f}`); }
      continue;
    }
    const x = JSON.parse(A), y = JSON.parse(B);
    if (x.length !== y.length) { diffs++; console.log(`COUNT ${f}: ${x.length} -> ${y.length}`); }
    x.forEach((n, i) => {
      nodes++;
      const m = y[i];
      const d = [];
      if (n.id !== m?.id) d.push(`id -> ${m?.id}`);
      if (JSON.stringify(n.rect) !== JSON.stringify(m?.rect)) d.push(`rect ${n.rect} -> ${m?.rect}`);
      for (const k of new Set([...Object.keys(n.style ?? {}), ...Object.keys(m?.style ?? {})])) if (n.style?.[k] !== m?.style?.[k]) d.push(`${k}: ${n.style?.[k]} -> ${m?.style?.[k]}`);
      if (!d.length) return;
      diffs++;
      const key = d.join("; ").slice(0, 400);
      if (!seen.has(key)) seen.set(key, { first: `${f} ${n.id}`, n: 0 });
      seen.get(key).n++;
    });
  }
  for (const [k, v] of [...seen].slice(0, 40)) console.log(`${v.n}x ${v.first}\n    ${k}`);
  console.log(`${files.length} files, ${nodes} nodes, ${diffs} differences`);
  process.exitCode = diffs ? 1 : 0;
}

if (mode === "capture" && a && b) await capture(a, b);
else if (mode === "compare" && a && b) compare(a, b);
else { console.error("usage: tools-parity.mjs capture <url> <dir> | compare <a> <b>"); process.exitCode = 2; }

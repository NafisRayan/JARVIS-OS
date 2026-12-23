// Drives the main interactions end to end and screenshots each open state.
// Needs scripts/mock-provider.cjs running. Refuses any database that isn't
// throwaway.
//
//   PARITY_PASSPHRASE=... node scripts/ui-flows.mjs <baseUrl> <outDir>
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { signIn, watchProblems } from "./lib/throwaway.mjs";

const [base, out] = process.argv.slice(2);
if (!base || !out) throw new Error("usage: ui-flows.mjs <baseUrl> <outDir>");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? "msedge" });
let failed = 0;

// UI_SIZE=desktop|mobile runs one half, so two servers can share the work.
for (const [size, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844]].filter(([s]) => !process.env.UI_SIZE || s === process.env.UI_SIZE)) {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block" });
  ctx.setDefaultTimeout(8000);
  await signIn(ctx.request, base);
  await ctx.clearCookies();
  const page = await ctx.newPage();
  const errors = [];
  watchProblems(page, (text) => errors.push(text));
  // The server refuses to list models from localhost (SSRF guard), so stub that
  // one read. Saving the pick still goes to the real API.
  await page.route("**/api/models", (r) => (r.request().method() === "GET" ? r.fulfill({ json: { models: ["mock-1", "mock-2"] } }) : r.continue()));
  const mobile = size === "mobile";
  const by = (role, name, opts = {}) => page.getByRole(role, { name, ...opts }).filter({ visible: true });
  const open = async (url) => { await page.goto("about:blank"); await page.goto(base + url, { waitUntil: "load" }); await page.waitForTimeout(1500); };
  const flow = async (name, fn) => {
    errors.length = 0;
    try {
      await fn();
      if (errors.length) throw new Error(`page errors: ${[...new Set(errors)].join(" | ")}`);
      console.log(`ok    ${size} ${name}`);
    } catch (e) {
      failed++;
      console.log(`FAIL  ${size} ${name}: ${String(e.message).split("\n").slice(0, 4).join(" ")}`);
    }
    await page.screenshot({ path: join(out, `${size}-${name}.png`) });
  };

  await flow("login", async () => {
    await page.goto(`${base}/login`);
    await page.getByLabel("Passphrase").fill("wrong");
    await page.keyboard.press("Enter");
    await page.getByRole("alert").filter({ hasText: /wrong/i }).waitFor();
    await page.getByLabel("Passphrase").fill(process.env.PARITY_PASSPHRASE);
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/os/);
  });
  const api = (method, url, data) => ctx.request.fetch(base + url, { method, data, headers: { origin: base } });
  const { providers } = await (await api("GET", "/api/providers")).json();
  if (!providers.length) {
    await flow("setup-wizard", async () => {
      await open("/os#/chat");
      await page.getByRole("dialog").waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor();
    });
    await api("POST", "/api/setup", { picks: [], done: true });
    const made = await (await api("POST", "/api/providers", { name: "Mock", kind: "ollama", baseUrl: "http://localhost:5175/v1", apiKey: "x", model: "mock-1" })).json();
    if (made.provider) await api("PUT", "/api/providers", { activeId: made.provider.id });
    else console.log("provider seed:", JSON.stringify(made));
    for (const name of ["Thesis", "Garden"]) await api("POST", "/api/projects", { name });
  }

  for (const [skin, url, box] of [["os", "/os#/chat", "Type a message"], ["basic", "/basic", "Ask JARVIS anything"]]) {
    await flow(`${skin}-chat-send`, async () => {
      await open(url);
      await page.getByPlaceholder(box).fill("What is on my list?");
      await page.keyboard.press("Enter");
      await page.getByText("All systems nominal", { exact: false }).last().waitFor({ timeout: 20000 });
    });
    await flow(`${skin}-model-picker`, async () => {
      await by("combobox", /model/i).or(by("button", /model/i)).first().click();
      for (const [term, pick] of [["-2", "mock-2"], ["-1", "mock-1"]]) {
        await page.getByPlaceholder("Search models…").fill(term);
        await page.waitForTimeout(300);
        await page.screenshot({ path: join(out, `${size}-${skin}-model-search.png`) });
        await page.keyboard.press("Enter");
        await by("button", new RegExp(`current: ${pick}`)).waitFor();
        if (term === "-2") await by("button", /change model/i).click();
      }
    });
    await page.keyboard.press("Escape");
    await flow(`${skin}-message-menu-delete`, async () => {
      await by("button", /more actions/i).last().click();
      await page.getByRole("menuitem", { name: /delete/i }).waitFor();
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(out, `${size}-${skin}-message-menu.png`) });
      const replies = page.getByText("All systems nominal", { exact: false }).filter({ visible: true });
      const before = await replies.count();
      await page.getByRole("menuitem", { name: /delete/i }).click();
      await page.waitForTimeout(800);
      if ((await replies.count()) !== before - 1) throw new Error("reply not deleted");
    });
    await page.keyboard.press("Escape");
    await flow(`${skin}-generation-settings`, async () => {
      await by("button", /generation/i).first().click();
      await page.getByRole("slider").first().waitFor();
      await page.waitForTimeout(400);
    });
    await page.keyboard.press("Escape");
    await flow(`${skin}-guide`, async () => {
      await by("button", /guide|help/i).first().click();
      await page.getByRole("dialog").waitFor();
      await page.waitForTimeout(600);
    });
    await page.keyboard.press("Escape");
    if (mobile) await flow(`${skin}-sidebar-sheet`, async () => {
      await by("button", /sidebar|sessions|menu|history/i).first().click();
      await page.getByRole("dialog").waitFor();
      await page.waitForTimeout(700);
    });
  }

  await flow("os-project-picker", async () => {
    await open("/os#/chat");
    await by("combobox", /project/i).first().click();
    await page.getByRole("option", { name: "Garden" }).first().waitFor();
  });
  await page.keyboard.press("Escape");

  await flow("data-todo-add-delete-undo", async () => {
    await open("/basic/data");
    const text = `Todo ${size} ${Date.now()}`;
    await page.getByPlaceholder("New to-do…").fill(text);
    await page.keyboard.press("Enter");
    const row = page.getByRole("listitem").filter({ hasText: text });
    await row.first().waitFor();
    await row.getByRole("checkbox").click();
    await row.getByRole("button", { name: /delete/i }).click();
    await page.getByRole("button", { name: "Undo" }).last().click();
    await page.getByRole("listitem").filter({ hasText: text }).first().waitFor();
  });

  for (const topic of ["Model", "Knowledge", "Channels", "Automation", "System"]) {
    await flow(`os-settings-${topic.toLowerCase()}`, async () => {
      if (topic === "Model") await open("/os#/settings");
      await by("tab", topic).click();
      await page.waitForTimeout(900);
      if (await page.getByText(/failed to load/i).filter({ visible: true }).count()) throw new Error("load failure shown");
    });
    await flow(`basic-settings-${topic.toLowerCase()}`, async () => {
      await open("/basic/settings");
      if (mobile) { await by("button", /topics/i).first().click(); await page.waitForTimeout(500); }
      await by("button", new RegExp(`^${topic}`)).first().click();
      await page.waitForTimeout(900);
      if (await page.getByText(/failed to load/i).filter({ visible: true }).count()) throw new Error("load failure shown");
    });
    if (topic !== "System") await open("/os#/settings");
  }
  await flow("settings-autosave", async () => {
    await open("/os#/settings");
    const city = page.getByLabel("Location").filter({ visible: true }).first();
    await city.fill(`Dhaka ${size}`);
    await page.getByText(/^Saved/).first().waitFor();
    await open("/basic/settings");
    const got = await (await api("GET", "/api/settings")).json();
    if (!JSON.stringify(got).includes(`Dhaka ${size}`)) throw new Error("not persisted");
  });
  await flow("api-key-pause-keeps-whole-key", async () => {
    await open("/os#/settings");
    const sent = [];
    page.on("request", (r) => r.method() === "PUT" && r.url().endsWith("/api/settings") && sent.push(r.postDataJSON()));
    const key = page.getByLabel("API key", { exact: true }).filter({ visible: true });
    await key.pressSequentially("sk-FIRSTHALF");
    await page.waitForTimeout(1500);
    await key.pressSequentially("SECONDHALF");
    await page.getByLabel("Base URL").filter({ visible: true }).focus();
    await page.waitForTimeout(1200);
    const keys = sent.filter((b) => "apiKey" in b).map((b) => b.apiKey);
    if (keys.join() !== "sk-FIRSTHALFSECONDHALF") throw new Error(`saved ${JSON.stringify(keys)}`);
  });
  await flow("back-closes-overlays", async () => {
    for (const openOverlay of [() => by("button", /guide|help/i).first().click(), () => by("button", /change model/i).click(), ...(mobile ? [] : [() => by("button", "Chat options").first().click({ force: true })])]) {
      await open("/os#/tools");
      await page.evaluate(() => void (location.hash = "#/chat"));
      await page.waitForTimeout(800);
      await openOverlay();
      const overlay = page.locator("[data-slot=dialog-content],[data-slot=popover-content],[data-slot=dropdown-menu-content]");
      await overlay.waitFor();
      await page.goBack();
      await page.waitForTimeout(800);
      if (await overlay.count()) throw new Error("overlay still open over Tools");
    }
  });
  await flow("agent-mode-needs-enter", async () => {
    const made = await api("POST", "/api/code/workspaces", { name: `Keys ${size}` });
    if (!made.ok()) throw new Error(`workspace: ${made.status()} ${await made.text()}`);
    await open("/os#/code");
    const sent = [];
    page.on("request", (r) => r.method() === "PATCH" && sent.push(r.postData()));
    await by("tab", "Sandbox").focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(600);
    if (sent.length) throw new Error(`arrow key sent ${sent}`);
    await by("combobox", /approval mode/i).focus();
    await page.keyboard.press("a");
    await page.waitForTimeout(600);
    if (sent.length) throw new Error(`letter key sent ${sent}`);
  });
  if (mobile) await flow("drawer-closes-when-docked", async () => {
    await open("/basic");
    await by("button", /sidebar|menu/i).first().click();
    await page.getByRole("dialog").waitFor();
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.waitForTimeout(700);
    const left = await page.getByRole("dialog").count();
    await page.setViewportSize({ width, height });
    if (left) throw new Error("drawer still open at 1180px");
  });
  if (mobile) await flow("code-workspaces-sheet", async () => {
    await open("/os#/code");
    await by("button", /workspace/i).first().click();
    await page.getByRole("dialog").waitFor();
    await page.waitForTimeout(700);
  });
  await ctx.close();
}
await browser.close();
console.log(failed ? `${failed} failed` : "all flows passed");
process.exitCode = failed ? 1 : 0;

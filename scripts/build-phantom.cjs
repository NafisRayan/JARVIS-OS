/* Generates phantom.css + phantomMarkup.ts from phantom-clone/ so the /phantom
 * route is a 1:1 port of the clone (user requirement: look EXACTLY the same).
 * Run: node scripts/build-phantom.cjs  (re-run whenever phantom-clone changes) */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const cloneCss = fs.readFileSync(path.join(ROOT, "phantom-clone/css/styles.css"), "utf8");
const cloneHtml = fs.readFileSync(path.join(ROOT, "phantom-clone/index.html"), "utf8");

/* ---------- CSS: scope every selector under .ph-root ---------- */
function scopeCss(css) {
  const out = [];
  const stack = []; // 'media' | 'keyframes' | 'root'
  const adjust = (line) => {
    const open = (line.match(/\{/g) || []).length;
    const close = (line.match(/\}/g) || []).length;
    for (let i = 0; i < open; i++) stack.push("root");
    for (let i = 0; i < close; i++) stack.pop();
  };
  for (const line of css.split("\n")) {
    const trimmed = line.trim();
    const top = stack[stack.length - 1];

    if (top === "keyframes") {
      out.push(line);
      adjust(line);
      continue;
    }
    if (/^@keyframes\s/.test(trimmed)) {
      out.push(line);
      const before = stack.length;
      adjust(line);
      for (let i = before; i < stack.length; i++) stack[i] = "keyframes";
      continue;
    }
    const selMatch = line.match(/^([^{}@][^{}]*)\{/);
    if (selMatch) {
      const sel = selMatch[1].trim();
      const rest = line.slice(line.indexOf("{"));
      const scoped = sel
        .split(",")
        .map((s) => {
          s = s.trim();
          if (!s) return s;
          if (s === ":root") return ".ph-root";
          if (s === "html" || s === "body") return ".ph-root";
          if (s.startsWith("body ")) return ".ph-root " + s.slice(5);
          return ".ph-root " + s;
        })
        .join(", ");
      out.push(scoped + rest);
      adjust(line);
      continue;
    }
    out.push(line);
    adjust(line);
  }
  return out.join("\n");
}

/* ---------- HTML: strip head/scripts, fix asset paths, add JARVIS extras ---------- */
function extractMarkup(html) {
  let m = html.match(/<body>([\s\S]*)<\/body>/);
  let body = m[1];
  // strip clone scripts (behaviors are ported into React)
  body = body.replace(/<script[\s\S]*?<\/script>/g, "");
  // asset path: served at /phantom/assets
  body = body.replace(/src="assets\//g, 'src="/phantom/assets/');
  body = body.replace(/href="assets\//g, 'href="/phantom/assets/');

  // JARVIS additions, styled purely with the clone's own classes/idioms:
  const sessionsOverlay = `
<!-- ============ ALL TOOLS OVERLAY (JARVIS) ============ -->
<div class="overlay projects-overlay" id="sessionsOverlay">
  <div class="projects-head">
    <h2 class="display">All tools</h2>
    <h2 class="display dim" id="sessionCount">0 tools</h2>
    <input class="tool-search mono" id="toolSearch" placeholder="SEARCH TOOLS" autocomplete="off" />
    <button class="proj-close" id="sessionsClose" aria-label="Close">
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
    </button>
  </div>
  <div class="projects-list" id="sessionsList"></div>
</div>
`;

  const settingsView = `
<!-- ============ SETTINGS VIEW (JARVIS) ============ -->
<section class="view page" id="view-settings" style="background:#030303;">
  <div id="ph-settings-root"></div>
</section>
`;

  // careers pill → in-app settings view (user mapping: Tools, Chat, Settings)
  body = body.replace(
    '<a href="#/careers" data-nav="careers">Careers</a>',
    '<a href="#/settings" data-nav="settings">Settings</a>',
  );
  body = body.replace('<a href="#/work" data-nav="work" class="active">Work</a>', '<a href="#/work" data-nav="work" class="active">Tools</a>');
  body = body.replace('<a href="#/about" data-nav="about">About</a>', '<a href="#/about" data-nav="about">Chat</a>');

  // Tools view (Work pill) = the ORIGINAL fullscreen WebGL grid, 1:1 clone structure.
  // Tiles are JARVIS feature tiles (canvas-rendered, phantom composition, with icons).
  body = body.replace(
    /<section class="view[^"]*" id="view-work">[\s\S]*?<!-- ============ ABOUT ============ -->/,
    `<section class="view active" id="view-work">
  <div class="grid-wrap">
    <div class="grid-host" id="gridHost"></div>
    <div class="grid-loading" id="gridLoading">LOADING TILES</div>
  </div>
</section>

<!-- ============ ABOUT ============ -->`,
  );

  // SYSTEM page settings card → phantom settings
  body = body.replace(
    '<a class="role-card" href="/settings">',
    '<a class="role-card" href="/phantom/settings">',
  );

  // view-toggles becomes a sliding toggle: white indicator glides grid <-> burger
  body = body.replace(
    '<div class="view-toggles">',
    '<div class="view-toggles">\n    <span class="vt-ind" aria-hidden="true"></span>',
  );

  // lucide icons for the chrome buttons (grid + burger)
  body = body.replace(/<svg viewBox="0 0 20 20">[\s\S]*?<\/svg>/,
    '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg>');
  body = body.replace(/<button class="burger-btn" id="burgerBtn" aria-label="Menu">\r?\n\s*<i><\/i><i><\/i><i><\/i>\r?\n\s*<\/button>/,
    '<button class="burger-btn" id="burgerBtn" aria-label="Menu">\r\n      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/><line x1="4" x2="20" y1="6" y2="6"/></svg>\r\n    </button>');

  // sessions overlay (chat history, list form) goes before bottom chrome
  body = body.replace('<!-- ============ BOTTOM CHROME ============ -->', sessionsOverlay + settingsView + '\n<!-- ============ BOTTOM CHROME ============ -->');

  // JARVIS content swaps — structure/classes untouched, words become JARVIS's.
  const swaps = [
    // tagline
    [/PHANTOM IS A TECHNOLOGY-LED<br>CREATIVE AGENCY CRAFTING<br>EXPERIENCES FOR GLOBAL BRANDS\./, "JARVIS IS A PERSONAL AI<br>THAT LISTENS, RESEARCHES<br>AND ACTS FOR YOU."],
    // about tabs
    [/<button class="tab active" data-tab="agency">Agency<\/button>/, '<button class="tab active" data-tab="agency">FEATURES</button>'],
    [/<button class="tab" data-tab="approach">Approach<\/button>/, '<button class="tab" data-tab="approach">SYSTEM</button>'],
    [/id="heroKicker">AGENCY</, 'id="heroKicker">FEATURES<'],
    [/TECHNOLOGY<br>FOCUSED AND<br>CREATIVELY&nbsp;DRIVEN<span class="reg">®<\/span>/, "NEWS, WEATHER,<br>IMAGES, VIDEO,<br>MEMORY&nbsp;&amp; MORE<span class=\"reg\">®</span>"],
  ];
  for (const [re, to] of swaps) body = body.replace(re, to);

  // agencyBody: the three split-sections become JARVIS feature families
  body = body.replace(
    /<div id="agencyBody">[\s\S]*?<div class="showreel">/,
    `<div id="agencyBody">
      <div class="intro-block">
        <span class="intro-label mono">FEATURES</span>
        <p class="display-md">Everything JARVIS can do, live right now. Ask in chat — or tap a tile in Work to pick up where you left off.</p>
      </div>

      <div class="intro-block">
        <span class="intro-label mono">FAMILIES</span>
        <p class="display-md">Three families cover the full toolkit. Every tool is exposed to the model as a first-class capability.</p>
      </div>

      <div class="split-section">
        <span class="ss-dot"></span>
        <div class="ss-title"><h2>Generate</h2></div>
        <div class="ss-text">
          <p>Images and video from a sentence.</p>
          <p>Seeded procedural art, or your provider's image and video models. Quizzes on demand.</p>
          <a class="cta-pill mono" href="#/chat">GENERATE IN CHAT</a>
        </div>
        <div class="ss-img"><img src="/phantom/assets/a_product.jpg" alt=""></div>
      </div>

      <div class="split-section">
        <span class="ss-dot"></span>
        <div class="ss-title"><h2>Research</h2></div>
        <div class="ss-text">
          <p>News, web search and page reading.</p>
          <p>Deep Research mode runs multi-hop searches with citations. Documents upload and answer back.</p>
          <a class="cta-pill mono" href="#/chat">RESEARCH IN CHAT</a>
        </div>
        <div class="ss-img"><img src="/phantom/assets/a_comm.jpg" alt=""></div>
      </div>

      <div class="split-section">
        <span class="ss-dot"></span>
        <div class="ss-title"><h2>Automate</h2></div>
        <div class="ss-text">
          <p>Reminders, schedules and agent-created routines.</p>
          <p>Cron-driven agents, push notifications and audio briefings — hands-free.</p>
          <a class="cta-pill mono" href="#/chat">AUTOMATE IN CHAT</a>
        </div>
        <div class="ss-img"><img src="/phantom/assets/w_buds.jpg" alt=""></div>
      </div>

    <div class="showreel">`,
  );

  // logo-wall → tool wall; drop studios + team; recognition → proven
  const toolWall = `<div class="logo-wall">
        <span class="lg lg-bold">NEWS</span><span class="lg">WEATHER</span><span class="lg lg-wide">WEB SEARCH</span><span class="lg">READ WEB</span><span class="lg lg-low">gmail</span><span class="lg lg-cond">DRAFTS</span>
        <span class="lg lg-ft">CAL<span>CALENDAR</span></span><span class="lg lg-dot">TASKS</span><span class="lg">MEMORY</span><span class="lg lg-wide">DOCUMENTS</span><span class="lg lg-bold">IMAGES</span><span class="lg">VIDEO</span>
        <span class="lg lg-script">Quiz</span><span class="lg">REMINDERS</span><span class="lg lg-wide">SCHEDULES</span><span class="lg">AUTOMATIONS</span><span class="lg lg-low">push</span><span class="lg lg-cond">BACKUP</span>
        <span class="lg">SKILLS</span><span class="lg lg-wide">RUN CODE</span><span class="lg lg-bold">DEEP RESEARCH</span><span class="lg">VOICE</span><span class="lg lg-low">usage</span><span class="lg">HISTORY</span>
      </div>

      <div class="recognition">`;
  body = body.replace(/<div class="logo-wall">[\s\S]*?<div class="recognition">/, toolWall);

  body = body.replace(
    /<span class="intro-label mono">RECOGNITION<\/span>\s*<p class="display-md">Our legacy of incredible partnerships and projects have been recognised across over 100 industry's most celebrated global awards.<\/p>\s*<a class="cta-pill mono" href="#">HIGHLIGHTS<\/a>/,
    `<span class="intro-label mono">PROVEN</span>
        <p class="display-md">Not a mockup — every capability above is wired to the live agent: typed end to end, regression-tested, verified against a real model before it ships.</p>
        <a class="cta-pill mono" href="#/chat">TRY IT IN CHAT</a>`,
  );

  // approach panel (SYSTEM tab): Discover/Define/Deliver → Connect/Intelligence/Operations
  body = body
    .replace(/<div class="ss-title"><h2>Discover<\/h2>[\s\S]*?<p>Deep immersion into your brand, your audience and the technology that connects them.<\/p>/,
      `<div class="ss-title"><h2>Connect</h2></div>
        <div class="ss-text">
          <p>Gmail, Calendar and Tasks — OAuth-scoped.</p>
          <p>Read the inbox, draft replies, find events, manage task lists.</p>`)
    .replace(/<div class="ss-title"><h2>Define<\/h2>[\s\S]*?<p>Rapid prototyping turns strategy into experiences we can test, measure and refine.<\/p>/,
      `<div class="ss-title"><h2>Intelligence</h2></div>
        <div class="ss-text">
          <p>Long-term memory with semantic recall.</p>
          <p>Embeddings-backed document RAG and installed skills extend what the model knows.</p>`)
    .replace(/<div class="ss-title"><h2>Deliver<\/h2>[\s\S]*?<p>We ship, maintain and evolve world-class products long after launch day.<\/p>/,
      `<div class="ss-title"><h2>Operations</h2></div>
        <div class="ss-text">
          <p>Backups, usage accounting and web push.</p>
          <p>Cron keeps reminders and scheduled agents firing while you are away.</p>`);

  // footer addresses → JARVIS
  body = body.replace(
    /<p>PHANTOM<span class="reg">®<\/span><br>3RD FLOOR<br>BLOCKCHAIN HOUSE<br>17 BROADWICK STREET<br>LONDON, W1F 0DE<br>UNITED KINGDOM<\/p>/g,
    '<p>JARVIS<span class="reg">®</span><br>PERSONAL AI<br>RUNS LOCALLY<br>OR ON VERCEL<br>BRING YOUR OWN<br>MODEL</p>',
  );
  body = body.replace(
    /<p>PHQ<span class="reg">®<\/span><br>1 FARADAY STREET<br>LEVEL 1, OFFICES 6-7<br>AUCKLAND, 1052<br>NEW ZEALAND<\/p>/g,
    '<p>ANY MODEL<span class="reg">®</span><br>OPENAI-COMPATIBLE<br>BASE URL + KEY<br>LIVE IN SETTINGS<br>SWAP ANYTIME<br>NO VENDOR LOCK</p>',
  );

  // About view becomes the chat surface — sidebar (history) + main (chat), classic structure
  body = body.replace(
    /<section class="view page about" id="view-about">[\s\S]*?<!-- ============ CAREERS ============ -->/,
    `<section class="view page" id="view-about" style="background:#030303;">
  <div class="chat-shell">
    <aside class="chat-sidebar" id="ph-history-strip"></aside>
    <button class="chat-sideopen" id="ph-sideopen" aria-label="Show sidebar"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></button>
    <div class="chat-main" id="ph-chat-root"></div>
  </div>
</section>

<!-- ============ CAREERS ============ -->`,
  );

  // Careers view → SYSTEM page (clone layout, JARVIS content)
  body = body.replace(
    /<div class="careers-manifesto">[\s\S]*?<footer class="about-footer careers-footer">/,
    `<div class="careers-manifesto">
      <div class="left-label mono"><span class="dot"></span> SYSTEM</div>
      <p class="display-md">JARVIS runs on any OpenAI-compatible model you bring. Everything is typed, tested and self-hostable — your keys, your data, your machine.</p>
      <a class="talk-btn inline" href="/settings">Open settings</a>
    </div>

    <div class="pa-row">
      <div class="left-label mono"><span class="dot"></span> JARVIS IS</div>
      <h2 class="pa-word">Local</h2>
      <p class="pa-copy">Embeds a real Postgres in-process for zero-setup development, and runs the whole stack on your machine. Deploy to Vercel with a Neon URL when you want it everywhere.</p>
    </div>

    <div class="pa-row">
      <div class="left-label mono"><span class="dot"></span> JARVIS IS</div>
      <h2 class="pa-word">Typed</h2>
      <p class="pa-copy">End to end, TypeScript strict. A regression suite covers the agent loop, tools, stores and routes — green before anything ships.</p>
      <div class="pa-object"><img src="/phantom/assets/a_pigeon.jpg" alt=""></div>
    </div>

    <div class="pa-row">
      <div class="left-label mono"><span class="dot"></span> JARVIS IS</div>
      <h2 class="pa-word">Proven</h2>
      <p class="pa-copy">Verified against a real model, not a mock: streamed tool calls, TTS audio, image generation, scheduled agents — all exercised live.</p>
      <div class="pa-object"><img src="/phantom/assets/w_ghost.jpg" alt=""></div>
    </div>

    <div class="roles-section" id="quick-links">
      <div class="left-label mono"><span class="dot"></span> QUICK</div>
      <h2 class="display-md">Jump to:</h2>
      <div class="role-cards">
        <a class="role-card" href="/settings">
          <span class="mono cat">SYSTEM</span>
          <span class="title">Settings &amp; model</span>
          <span class="arrow">&#10142;</span>
        </a>
        <a class="role-card" href="/data">
          <span class="mono cat">DATA</span>
          <span class="title">My data</span>
          <span class="arrow">&#10142;</span>
        </a>
        <a class="role-card" href="/">
          <span class="mono cat">UI</span>
          <span class="title">Classic interface</span>
          <span class="arrow">&#10142;</span>
        </a>
        <a class="role-card empty" href="#" aria-label="More coming soon">
          <span class="arrow">&#10142;</span>
        </a>
      </div>
    </div>

    <footer class="about-footer careers-footer">`,
  );

  return body;
}

const css = `/* ============================================================
   JARVIS // PHANTOM — generated from phantom-clone/css/styles.css
   1:1 port, every selector scoped under .ph-root. DO NOT HAND-EDIT:
   re-run node scripts/build-phantom.cjs after changing the clone.
   ============================================================ */
` + scopeCss(cloneCss) + `

/* ============ JARVIS tools landing (Work pill) ============ */
.ph-root .tools-inner{max-width:1180px;margin:0 auto;padding:150px 44px 160px;}
.ph-root .tool-search{
  position:absolute;right:44px;top:6px;width:280px;
  background:transparent;border:0;border-bottom:1px solid var(--hairline);
  color:#fff;font-size:13px;letter-spacing:.08em;padding:10px 4px;outline:0;
  transition:border-color .25s var(--ease);
}
.ph-root .tool-search:focus{border-color:#fff;}
.ph-root .tool-search::placeholder{color:#5a5a5a;}
/* keep the bottom-left view-toggles above the overlay so it can be toggled from there */
.ph-root .chrome-bottom{z-index:60;}
/* sliding white indicator: under grid icon by default, glides to burger when the list is open */
.ph-root .vt-ind{
  position:absolute;top:3px;left:3px;width:54px;height:54px;border-radius:999px;background:#fff;z-index:1;
  transition:left .35s var(--ease);
}
.ph-root:has(#sessionsOverlay.open) .vt-ind{left:calc(100% - 57px);}
.ph-root .grid-btn,.ph-root .burger-btn{position:relative;z-index:2;background:none;}
.ph-root .grid-btn svg{fill:#0d0d0d;transition:fill .3s;}
.ph-root .burger-btn svg{stroke:#c7c7c7;transition:stroke .3s;}
.ph-root:has(#sessionsOverlay.open) .grid-btn svg{fill:#c7c7c7;}
.ph-root:has(#sessionsOverlay.open) .burger-btn svg{stroke:#0d0d0d;}
/* the pill nav is redundant while the tools list is open */
.ph-root:has(#sessionsOverlay.open) .pill-nav{display:none;}
/* Settings view: chrome hidden except the pill nav — which FLIES to the top-right */
.ph-root:has(#view-settings.active) .chrome-top .logo,
.ph-root:has(#view-settings.active) .chrome-top .sound-toggle,
.ph-root:has(#view-settings.active) .chrome-top .tagline,
.ph-root:has(#view-settings.active) .chrome-top .clocks,
.ph-root:has(#view-settings.active) .chrome-top .talk-btn,
.ph-root:has(#view-settings.active) .view-toggles{display:none;}
.ph-root:has(#view-settings.active) .pill-nav{
  left:calc(100vw - 44px);
  bottom:calc(100vh - 92px);
  transform:translateX(-100%);
}
.ph-root:has(#view-settings.active) .pill-nav a{padding:0 26px;line-height:52px;font-size:15px;}
.ph-root .tools-greet{
  text-align:center;font-size:13px;letter-spacing:.06em;color:#d7d7d7;
  margin-bottom:18px;
}
.ph-root .tools-display{
  text-align:center;font-size:clamp(40px,6vw,88px);font-weight:500;
  letter-spacing:-.03em;line-height:1.02;color:#fff;
}
.ph-root .tools-sub{
  text-align:center;font-size:10px;letter-spacing:.14em;color:#6f6f6f;
  margin:34px 0 60px;
}
.ph-root .tools-cards{margin-left:0;max-width:none;}
.ph-root .tool-card .desc{
  margin-top:auto;font-size:14px;line-height:1.4;color:#9a9a9a;
  margin-bottom:56px;
}
.ph-root .tool-card .title{margin-bottom:8px;}
.ph-root .tool-card .cat{margin-bottom:auto;}
.ph-root .tools-gridlabel{
  text-align:center;font-size:10px;letter-spacing:.14em;color:#6f6f6f;
  margin:100px 0 30px;
}
.ph-root .grid-wrap{border-radius:12px;overflow:hidden;}
/* All-tools overlay: smooth scrolling list + floating Lucide X close button */
.ph-root .projects-list{scroll-behavior:smooth;}
.ph-root .proj-close{
  position:fixed;top:24px;right:24px;z-index:60;
  width:52px;height:52px;border-radius:999px;
  background:rgba(46,46,46,.72);backdrop-filter:blur(12px);
  display:flex;align-items:center;justify-content:center;color:#fff;
  transition:background .2s,transform .2s var(--ease);
}
.ph-root .proj-close:hover{background:rgba(70,70,70,.85);transform:scale(1.05);}

/* JARVIS: below 1600px the clone's absolute %-positions crowd together —
   switch the top chrome to a flex row (no overlaps at any width) */
@media (max-width:1600px){
  .ph-root .chrome-top{
    height:auto;display:flex;align-items:center;gap:22px;
    padding:16px 24px 12px;
  }
  .ph-root .logo{position:static;width:44px;height:72px;}
  .ph-root .sound-toggle{position:static;}
  .ph-root .tagline{position:static;max-width:230px;}
  .ph-root .clocks{position:static;margin-left:auto;gap:14px;}
  .ph-root .clock .tz{margin-left:6px;}
  .ph-root .talk-btn{position:static;padding:14px 24px;font-size:15px;}
}

/* ============ Topbar shadow: 3D tools screen only ============ */
/* Covers from the very top (behind the chrome text) fading down; z-index -1
   keeps it behind the chrome elements but above the canvas. */
.ph-root:has(#view-work.active) .chrome-top::after{
  content:"";position:absolute;left:0;right:0;top:0;height:260px;
  background:linear-gradient(180deg,
    rgba(3,3,3,.8) 0%,
    rgba(3,3,3,.62) 22%,
    rgba(3,3,3,.4) 42%,
    rgba(3,3,3,.2) 62%,
    rgba(3,3,3,.08) 80%,
    rgba(3,3,3,0) 100%);
  pointer-events:none;z-index:-1;
}

/* ============ JARVIS settings page — clone idioms ============ */
.ph-root .pset{height:100%;overflow-y:auto;max-width:none;width:100%;margin:0 auto;padding:40px 44px 110px;scrollbar-width:none;}
.ph-root .pset::-webkit-scrollbar{display:none;}
/* Settings view: enters FROM the top-right, gliding down-left into place */
.ph-root #view-settings:not(.active){transform:translate(120px,-90px);}
.ph-root .pset-grid{
  display:grid;grid-template-columns:repeat(3,1fr);gap:20px;align-items:start;
}
@media (max-width:1100px){
  .ph-root .pset-grid{grid-template-columns:1fr;}
}
.ph-root .pset-head{display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:44px;}
.ph-root .clock{font-variant-numeric:tabular-nums;}
.ph-root .burger-btn{width:54px;} /* match the grid button + indicator circle for exact centering */
.ph-root .pset-pillnav{position:relative;display:flex;background:var(--pill-bg);border-radius:999px;padding:4px;width:max-content;}
.ph-root .pset-pillnav-ind{
  position:absolute;top:4px;bottom:4px;left:4px;width:0;
  background:#fff;border-radius:999px;z-index:1;
  transition:left .35s var(--ease),width .35s var(--ease);
}
.ph-root .pset-pillnav-a{
  position:relative;z-index:2;
  padding:12px 24px;border-radius:999px;font-size:15px;font-weight:500;
  color:#e6e6e6;transition:color .3s,background .3s;
}
.ph-root .pset-pillnav-a:hover{color:#fff;}
.ph-root .pset-pillnav-a.active{background:#fff;color:#0d0d0d;}
.ph-root .pset-kicker{font-size:11px;letter-spacing:.1em;color:#cfcfcf;display:block;margin-bottom:14px;}
.ph-root .pset-title{font-size:clamp(36px,5vw,72px);font-weight:500;letter-spacing:-.028em;line-height:.94;text-transform:uppercase;}
.ph-root .pset-card{
  background:#121212;border:1px solid var(--hairline);border-radius:16px;
  padding:34px;margin-bottom:26px;
}
.ph-root .pset-h2{font-size:22px;font-weight:500;letter-spacing:-.02em;margin-bottom:24px;}
.ph-root .pset-label{display:block;font-family:var(--mono);font-size:11px;letter-spacing:.05em;color:#cfcfcf;margin:22px 0 8px;}
.ph-root .pset-input{
  width:100%;background:#0c0c0c;border:1px solid var(--hairline);border-radius:10px;
  color:#fff;font-family:var(--sans);font-size:15px;padding:13px 16px;outline:0;
  transition:border-color .25s var(--ease);
}
.ph-root .pset-input:focus{border-color:#fff;}
.ph-root .pset-input:disabled{opacity:.4;}
.ph-root .pset-input option{background:#121212;color:#fff;}
.ph-root .pset-row{display:flex;align-items:center;gap:22px;margin-top:18px;flex-wrap:wrap;}
.ph-root .pset-current{font-size:11px;letter-spacing:.05em;color:#d9d9d9;display:flex;align-items:center;line-height:1;}
.ph-root .pset-model.empty{color:#6f6f6f;cursor:default;}
.ph-root .pset-models{
  margin-top:14px;display:flex;flex-direction:column;max-height:260px;overflow-y:auto;
  border:1px solid var(--hairline);border-radius:10px;scrollbar-width:thin;scrollbar-color:#3a3a3a transparent;
}
.ph-root .pset-model{
  text-align:left;font-family:var(--mono);font-size:12px;color:#d9d9d9;
  padding:10px 16px;border-bottom:1px solid rgba(255,255,255,.08);
  transition:background .2s;
}
.ph-root .pset-model:hover{background:rgba(255,255,255,.06);color:#fff;}
.ph-root .pset-model.active{color:#fff;background:rgba(255,255,255,.1);}
.ph-root .pset-checks{display:flex;gap:28px;flex-wrap:wrap;margin-top:24px;}
.ph-root .pset-checks label,.ph-root .pset-radios label{
  display:flex;align-items:center;gap:9px;font-size:15px;font-weight:500;color:#fff;cursor:pointer;
}
.ph-root .pset-checks input,.ph-root .pset-radios input{accent-color:#fff;width:16px;height:16px;}
.ph-root .pset-radios{display:flex;flex-direction:column;gap:12px;margin:8px 0 6px;}
.ph-root .pset-save{
  position:fixed;right:44px;bottom:24px;z-index:40;
  display:flex;align-items:center;justify-content:flex-end;gap:26px;margin:0;
}
.ph-root .pset-savebtn{
  background:#fff;color:#0a0a0a;border-radius:999px;padding:20px 44px;
  font-size:17px;font-weight:500;transition:transform .25s var(--ease);
}
.ph-root .pset-savebtn:hover{transform:scale(1.04);}
.ph-root .pset-savebtn:disabled{opacity:.5;}
.ph-root .pset-status{font-size:11px;letter-spacing:.05em;color:#d9d9d9;}

/* ============ Chat view: hide clone chrome pieces that collide ============ */
/* (logo + SOUND toggle stay; tagline/clocks/talk-pill/view-toggles go.
   pill-nav STAYS — it slides to the sidebar footer slot on this view) */
.ph-root:has(#view-about.active) .view-toggles,
.ph-root:has(#view-about.active) .tagline,
.ph-root:has(#view-about.active) .clocks,
.ph-root:has(#view-about.active) .talk-btn:not(.inline),
.ph-root:has(#view-about.active) .sound-toggle,
.ph-root:has(#view-about.active) .logo{display:none;}
.ph-root:has(#view-about.active) .chat-sidebar{padding-top:40px;}
.ph-root:has(#view-about.active) .chat-compose{padding-bottom:56px;}
.ph-root:has(#view-about.active) .chat-sidebar{padding-bottom:56px;}

.ph-root .chat-modelbtn{
  font: inherit;color:#fff;background:none;border:0;cursor:pointer;
  border-bottom:1px dashed rgba(255,255,255,.4);padding-bottom:1px;
}
.ph-root .chat-modelbtn:hover{border-bottom-style:solid;}
.ph-root .chat-modelmenu{
  position:absolute;left:0;top:calc(100% + 10px);width:480px;
  background:rgba(22,22,22,.9);backdrop-filter:blur(14px);
  border:1px solid var(--hairline);border-radius:18px;
  box-shadow:0 24px 70px rgba(0,0,0,.55);
  z-index:80;padding:8px;
}
.ph-root .chat-modelsearch{
  width:calc(100% - 44px);margin:6px 22px;background:transparent;
  border:0;border-bottom:1px solid var(--hairline);outline:0;
  color:#fff;font-family:var(--mono);font-size:13px;letter-spacing:.05em;
  padding:10px 6px;
}
.ph-root .chat-modelsearch::placeholder{color:#5a5a5a;}
.ph-root .chat-modellist{
  max-height:300px;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#3a3a3a transparent;
  margin-top:4px;padding:0 22px 12px;
}
.ph-root .chat-modelitem{
  display:block;width:100%;text-align:left;font-family:var(--mono);font-size:12.5px;
  color:#d9d9d9;padding:12px 14px;border-radius:9px;margin-bottom:2px;
  transition:background .15s;
}
.ph-root .chat-modelitem:hover{background:rgba(255,255,255,.07);color:#fff;}
.ph-root .chat-modelitem.active{background:#fff;color:#0d0d0d;}
.ph-root .chat-modelitem.empty{color:#6f6f6f;cursor:default;}
.ph-root .chat-modelitem.empty:hover{background:none;color:#6f6f6f;}

/* ============ JARVIS chat view — styled with the clone's own idioms ============ */
.ph-root .chat-msg-user-wrap{display:flex;flex-direction:column;align-items:flex-end;}
.ph-root .chat-user-img{
  width:200px;max-width:60%;border-radius:14px;display:block;
  margin:4px 2px 8px;border:1px solid var(--hairline);
}
.ph-root .chat-modetoggle{
  position:relative;display:flex;align-items:center;
  background:var(--pill-bg);border-radius:999px;padding:4px;width:max-content;
}
.ph-root .chat-mode-ind{
  position:absolute;top:4px;bottom:4px;left:4px;width:0;
  background:#fff;border-radius:999px;z-index:1;
  transition:left .35s var(--ease),width .35s var(--ease);
}
.ph-root .chat-modebtn{
  position:relative;z-index:2;font-family:var(--mono);font-size:10px;letter-spacing:.1em;
  padding:7px 16px;border-radius:999px;border:0;background:none;
  color:#fff;transition:color .3s;white-space:nowrap;
}
.ph-root .chat-modebtn.active{color:#0d0d0d;}
/* View switches: opacity-led fade with a subtle diagonal drift (smooth, no jank) */
.ph-root .view{transform:translate(40px,-30px);will-change:transform,opacity;}
.ph-root .view.active{transform:none;}
/* Settings view: enters FROM the top-right — subtle offset only (opacity-led) */
.ph-root #view-settings:not(.active){transform:translate(30px,-24px);}
/* Settings content fades in (opacity only — no transform, so the fixed save
   button stays viewport-anchored and nothing competes with the view fade) */
@keyframes pset-fade{from{opacity:0;}to{opacity:1;}}
.ph-root .pset{animation:pset-fade .35s ease-out both;}
/* Chat view: pill nav glides from bottom-center into the sidebar footer slot,
   replacing the TOOLS/SETTINGS buttons there (smooth, clone ease) */
.ph-root:has(#view-about.active) .chat-sidfoot{display:none;}
.ph-root .pill-nav{
  left:calc(50% - 152px); /* center: half of the ~305px capsule */
  bottom:38px;transform:none;
  transition:left .5s var(--ease),bottom .5s var(--ease);
}
.ph-root:has(#view-about.active) .pill-nav{
  left:18px;
}
.ph-root:has(#view-about.active) .pill-nav a{padding:0 22px;line-height:54px;font-size:15px;}
.ph-root:has(#view-about.active) .chat-sidfoot{display:none;}
/* Settings view: capsule flies DIAGONALLY up-right to the top-right spot */
.ph-root:has(#view-settings.active) .pill-nav{
  left:calc(100vw - 349px);
  bottom:calc(100vh - 98px);
  transform:none;
}
.ph-root .chat-shell{display:flex;height:100%;min-height:0;}
.ph-root .chat-sidtop{display:flex;align-items:center;gap:8px;}
.ph-root .chat-sidtop .chat-newbtn{flex:1;margin-bottom:0;white-space:nowrap;}
.ph-root .chat-sidcollapse{
  font-family:var(--mono);font-size:14px;color:#9a9a9a;flex-shrink:0;
  width:38px;height:38px;border:1px solid var(--hairline);border-radius:999px;
  transition:color .2s,border-color .2s;
}
.ph-root .chat-sidcollapse:hover{color:#fff;border-color:#fff;}
.ph-root .chat-sidfoot{margin-top:auto;display:flex;gap:8px;padding-top:14px;}
.ph-root .chat-sidfoot .chat-cbtn{flex:1;text-align:center;}
.ph-root .chat-sideopen{
  display:flex;position:fixed;left:18px;top:20px;z-index:50;
  width:44px;height:44px;border-radius:999px;color:#fff;cursor:pointer;
  background:rgba(46,46,46,.72);backdrop-filter:blur(12px);
  font-family:var(--mono);font-size:18px;
  align-items:center;justify-content:center;
  opacity:0;transform:scale(.5);pointer-events:none;
  transition:opacity .3s var(--ease),transform .3s var(--ease),background .2s;
}
.ph-root .chat-sideopen:hover{background:rgba(70,70,70,.85);}
.ph-root #view-about.sidebar-off .chat-sideopen{opacity:1;transform:scale(1);pointer-events:auto;}
.ph-root #view-about.sidebar-off .chat-label{padding-left:76px;}
.ph-root .ph-modes{
  position:relative;display:flex;align-items:center;
  background:var(--pill-bg);border-radius:999px;padding:4px;width:max-content;
}
.ph-root .ph-mode-ind{
  position:absolute;top:4px;bottom:4px;left:4px;width:0;
  background:#fff;border-radius:999px;z-index:1;
  transition:left .35s var(--ease),width .35s var(--ease);
}
.ph-root .ph-modes button{
  position:relative;z-index:2;font-family:var(--mono);font-size:10px;letter-spacing:.1em;
  padding:7px 16px;border-radius:999px;border:0;background:none;
  color:#fff;transition:color .3s;white-space:nowrap;
}
.ph-root .ph-modes button.active{color:#0d0d0d;}
.ph-root .ph-modes button.ph-attach-btn{
  border:1px dashed var(--hairline);color:#9a9a9a;margin-left:6px;
}
.ph-root .ph-modes button.ph-attach-btn:hover{color:#fff;border-color:#fff;}
.ph-root .chat-sidebar{
  transition:margin-left .45s var(--ease),opacity .35s var(--ease);
  width:300px;flex-shrink:0;border-right:1px solid var(--hairline);
  padding:110px 14px 130px;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#3a3a3a transparent;
  display:flex;flex-direction:column;gap:6px;
}
.ph-root .chat-newbtn{
  font-family:var(--mono);font-size:12px;letter-spacing:.08em;color:#fff;
  border:1px solid var(--hairline);border-radius:999px;padding:12px 18px;
  text-align:left;margin-bottom:18px;transition:border-color .25s var(--ease);
}
.ph-root .chat-newbtn:hover{border-color:#fff;}
.ph-root .chat-sidelabel{
  font-family:var(--mono);font-size:11px;letter-spacing:.1em;color:#9a9a9a;
  padding:6px 6px 2px;
}
.ph-root .chat-sidlink{
  font-family:var(--sans);font-size:15px;color:#e3e3e3;text-align:left;
  padding:9px 10px;border-radius:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  transition:background .2s;
}
.ph-root .chat-sidlink:hover{background:rgba(255,255,255,.06);}
.ph-root .chat-sidlink.active{background:rgba(255,255,255,.1);color:#fff;}
.ph-root .chat-sidmeta{
  font-family:var(--mono);font-size:10px;color:#6f6f6f;padding:0 10px 8px;letter-spacing:.05em;
}
.ph-root .chat-main{flex:1;min-width:0;display:flex;flex-direction:column;height:100%;}
@media (max-width:900px){
  .ph-root .chat-sidebar{display:none;}
  .ph-root .chat-label{padding:20px 20px 4px;}
  .ph-root .chat-scroll{padding:14px 20px 150px;}
  .ph-root .chat-compose{padding:16px 20px 120px;}
}
.ph-root .chat-inner{min-height:100%;display:flex;flex-direction:column;}
.ph-root .chat-label{
  display:flex;align-items:center;gap:10px;
  padding:26px 44px 8px;font-family:var(--mono);
  font-size:12px;letter-spacing:.08em;color:#dcdcdc;
}
.ph-root .chat-label .dot{width:7px;height:7px;}
.ph-root .chat-scroll{flex:1;overflow-y:auto;padding:18px 44px 150px;scrollbar-width:thin;scrollbar-color:#3a3a3a transparent;}
.ph-root .chat-msg-user{
  margin:26px 0 26px auto;max-width:560px;
  background:var(--pill-bg);border-radius:999px;padding:18px 28px;
  font-size:17px;line-height:1.45;font-weight:500;
}
.ph-root .chat-msg-user img{max-width:220px;border-radius:10px;display:block;margin-bottom:10px;}
.ph-root .chat-msg-ai{
  max-width:820px;border-top:1px solid var(--hairline);padding:44px 0 10px;
  font-size:17px;line-height:1.45;font-weight:500;color:#fff;
}
.ph-root .chat-msg-ai p{margin:0 0 1em;}
.ph-root .chat-msg-ai pre{background:#121212;border:1px solid var(--hairline);border-radius:10px;padding:16px;overflow-x:auto;font-family:var(--mono);font-size:12px;}
.ph-root .chat-msg-ai code{font-family:var(--mono);font-size:.9em;}
.ph-root .chat-msg-ai a{color:#d9d9d9;text-decoration:underline;text-underline-offset:3px;}
.ph-root .chat-msg-ai img{max-width:340px;border-radius:10px;}
.ph-root .chat-toolchips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px;}
.ph-root .chat-toolchips i{
  font-family:var(--mono);font-style:normal;font-size:10px;letter-spacing:.05em;color:#e8e8e8;
  background:var(--tag-bg);border-radius:999px;padding:4px 10px 5px;white-space:nowrap;
}
.ph-root .chat-toolchips i.on{background:#fff;color:#0d0d0d;}
.ph-root .chat-actions{display:flex;gap:26px;padding:6px 0 18px;}
.ph-root .chat-actions button{font-family:var(--mono);font-size:11px;letter-spacing:.05em;color:#d9d9d9;}
.ph-root .chat-actions button:hover{color:#fff;text-decoration:underline;text-underline-offset:3px;}
.ph-root .chat-followups{display:flex;flex-direction:column;gap:2px;border-top:1px solid var(--hairline);padding-top:8px;}
.ph-root .chat-followups button{
  display:flex;justify-content:space-between;align-items:center;text-align:left;
  padding:12px 0;font-size:17px;font-weight:500;letter-spacing:-.015em;color:#fff;
  border-bottom:1px solid rgba(255,255,255,.1);transition:background .25s;
}
.ph-root .chat-followups button:hover{background:rgba(255,255,255,.045);}
.ph-root .chat-followups .arrow{color:#cfcfcf;font-size:20px;}
.ph-root .chat-error{font-family:var(--mono);font-size:11px;color:#e8e8e8;background:var(--tag-bg);border-radius:999px;padding:10px 18px;margin:14px 0;align-self:flex-start;}
.ph-root .chat-compose{
  border-top:1px solid var(--hairline);padding:26px 44px 120px;
  display:flex;flex-direction:column;gap:14px;background:#030303;
}
.ph-root .chat-compose textarea{
  background:transparent;border:0;outline:0;resize:none;color:#fff;
  font-size:clamp(22px,2.2vw,34px);font-weight:500;letter-spacing:-.02em;line-height:1.2;
  font-family:var(--sans);max-height:180px;width:100%;caret-color:#fff;
}
.ph-root .chat-compose textarea::placeholder{color:#4a4a4a;}
.ph-root .chat-compose-row{display:flex;align-items:center;gap:18px;}
.ph-root .chat-compose-row .spacer{flex:1;}
.ph-root .chat-cbtn{
  font-family:var(--mono);font-size:11px;letter-spacing:.08em;color:#dcdcdc;
  border:1px solid var(--hairline);border-radius:999px;padding:9px 18px;
  transition:all .25s var(--ease);
}
.ph-root .chat-cbtn:hover{border-color:#fff;color:#fff;}
.ph-root .chat-cbtn.active{background:#fff;color:#0d0d0d;border-color:#fff;}
.ph-root .chat-csend{
  width:54px;height:54px;border-radius:50%;background:#fff;color:#0d0d0d;
  font-size:20px;display:flex;align-items:center;justify-content:center;
  transition:transform .25s var(--ease);
}
.ph-root .chat-csend:hover{transform:scale(1.06);}
.ph-root .chat-csend:disabled{opacity:.35;cursor:default;}
.ph-root .chat-attach{position:relative;display:inline-block;}
.ph-root .chat-attach img{width:96px;height:96px;object-fit:cover;border-radius:10px;border:1px solid var(--hairline);}
.ph-root .chat-attach button{
  position:absolute;top:-8px;right:-8px;width:22px;height:22px;border-radius:50%;
  background:#fff;color:#0d0d0d;font-size:12px;font-family:var(--mono);
}
.ph-root .chat-mic.listening{color:#fff;animation:eq .9s infinite ease-in-out;}
`;

/* ---------- write ---------- */
const cssOut = path.join(ROOT, "src/app/phantom/phantom.css");
fs.mkdirSync(path.dirname(cssOut), { recursive: true });
fs.writeFileSync(cssOut, css);

const markup = extractMarkup(cloneHtml)
  .replace(/`/g, "\\`")
  .replace(/\$\{/g, "\\${");
const tsOut = path.join(ROOT, "src/components/phantom/phantomMarkup.ts");
fs.writeFileSync(
  tsOut,
  `// GENERATED from phantom-clone/index.html — 1:1 DOM port (scripts stripped,
// assets re-pointed to /phantom/assets, JARVIS chat + sessions overlay added).
// DO NOT HAND-EDIT: re-run node scripts/build-phantom.cjs after changing the clone.
export const PHANTOM_MARKUP = \`\n${markup}\`;\n`
);

console.log("phantom.css:", css.length, "bytes; phantomMarkup.ts written");

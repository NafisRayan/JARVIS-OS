// GENERATED from phantom-clone/index.html — 1:1 DOM port (scripts stripped,
// assets re-pointed to /phantom/assets, JARVIS chat + sessions overlay added).
// DO NOT HAND-EDIT: re-run node scripts/build-phantom.cjs after changing the clone.
export const PHANTOM_MARKUP = `


<!-- ============ TOP CHROME ============ -->
<header class="chrome-top">
  <a class="logo" href="#/work" data-nav="work" aria-label="Phantom">
    <img src="/phantom/assets/logo.png" alt="Phantom®">
  </a>

  <button class="sound-toggle" id="soundToggle" aria-label="Toggle sound">
    <span class="eq"><i></i><i></i><i></i><i></i></span>
    <span class="mono">SOUND&nbsp;[<span id="soundState">OFF</span>]</span>
  </button>

  <p class="tagline mono">JARVIS IS A PERSONAL AI<br>THAT LISTENS, RESEARCHES<br>AND ACTS FOR YOU.</p>

  <div class="clocks mono">
    <div class="clock" id="clockLdn">
      <span class="dot"></span>
      <span class="city">LONDON,&nbsp;UK</span>
      <span class="time" id="ldnTime">10:18</span>
      <span class="tz" id="ldnTz">GMT+0</span>
    </div>
    <div class="clock dim" id="clockAuk">
      <span class="dot"></span>
      <span class="city">AUCKLAND,&nbsp;NZ</span>
      <span class="time" id="aukTime">22:18</span>
      <span class="tz" id="aukTz">GMT+13</span>
    </div>
  </div>

  <a class="talk-btn" href="mailto:hello@phantom.land">Let's Talk</a>
</header>

<!-- ============ WORK / INFINITE GRID ============ -->
<main>
<section class="view active" id="view-work">
  <div class="grid-wrap">
    <div class="grid-host" id="gridHost"></div>
    <div class="grid-loading" id="gridLoading">LOADING TILES</div>
  </div>
</section>

<!-- ============ ABOUT ============ -->
<section class="view page" id="view-about" style="background:#030303;">
  <div class="chat-shell">
    <aside class="chat-sidebar" id="ph-history-strip"></aside>
    <button class="chat-sideopen" id="ph-sideopen" aria-label="Show sidebar"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></button>
    <div class="chat-main" id="ph-chat-root"></div>
  </div>
</section>

<!-- ============ CAREERS ============ -->
<section class="view page careers" id="view-careers">
  <div class="careers-inner">
    <div class="careers-manifesto">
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

    <footer class="about-footer careers-footer">
      <div class="addr addr-l">
        <p>JARVIS<span class="reg">®</span><br>PERSONAL AI<br>RUNS LOCALLY<br>OR ON VERCEL<br>BRING YOUR OWN<br>MODEL</p>
      </div>
      <div class="sculpture"><img src="/phantom/assets/a_sculpture.jpg" alt=""></div>
      <div class="addr addr-r">
        <p>ANY MODEL<span class="reg">®</span><br>OPENAI-COMPATIBLE<br>BASE URL + KEY<br>LIVE IN SETTINGS<br>SWAP ANYTIME<br>NO VENDOR LOCK</p>
      </div>
    </footer>
  </div>
</section>
</main>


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

<!-- ============ SETTINGS VIEW (JARVIS) ============ -->
<section class="view page" id="view-settings" style="background:#030303;">
  <div id="ph-settings-root"></div>
</section>

<!-- ============ BOTTOM CHROME ============ -->
<div class="chrome-bottom">
  <div class="view-toggles">
    <span class="vt-ind" aria-hidden="true"></span>
    <button class="grid-btn" id="gridBtn" aria-label="All projects">
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg>
    </button>
    <button class="burger-btn" id="burgerBtn" aria-label="Menu">
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/><line x1="4" x2="20" y1="6" y2="6"/></svg>
    </button>
  </div>

  <nav class="pill-nav" id="pillNav">
    <span class="nav-indicator"></span>
    <a href="#/work" data-nav="work" class="active">Tools</a>
    <a href="#/about" data-nav="about">Chat</a>
    <a href="#/settings" data-nav="settings">Settings</a>
  </nav>
</div>

<!-- ============ COOKIE CARD ============ -->
<aside class="cookie-card" id="cookieCard">
  <p class="mono">WE USE COOKIES TO<br>ANALYSE OUR<br>TRAFFIC. FOR MORE<br>INFO, READ OUR<br><a href="#">PRIVACY POLICY</a></p>
  <div class="cookie-actions">
    <button id="cookieAccept">Accept</button>
    <button id="cookieDecline">Decline</button>
  </div>
</aside>

<!-- ============ ALL PROJECTS OVERLAY ============ -->
<div class="overlay projects-overlay" id="projectsOverlay">
  <div class="projects-head">
    <h2 class="display">All projects</h2>
    <h2 class="display dim" id="projCount">93 projects</h2>
  </div>
  <div class="projects-list" id="projectsList"></div>
</div>



`;

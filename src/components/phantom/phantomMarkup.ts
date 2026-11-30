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
<section class="view page" id="view-work" style="background:#030303;">
  <div class="tools-inner">
    <p class="tools-greet mono" id="toolsGreet">Good evening, sir</p>
    <h1 class="tools-display">Create, explore,<br>be inspired</h1>
    <p class="tools-sub mono">TAP A TOOL — IT OPENS CHAT, PRE-FILLED. FULL HISTORY LIVES UNDER CHAT.</p>
    <div class="role-cards tools-cards" id="toolsCards">
      <button class="role-card tool-card" data-seed="Generate an image of ">
          <span class="mono cat">GENERATE</span>
          <span class="title">Image studio</span>
          <span class="desc">pictures from a description</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="Generate a short video of ">
          <span class="mono cat">GENERATE</span>
          <span class="title">Video generation</span>
          <span class="desc">short clips from text</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="Do deep research on ">
          <span class="mono cat">RESEARCH</span>
          <span class="title">Deep research</span>
          <span class="desc">multi-hop, cited answers</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="Give me the latest news headlines.">
          <span class="mono cat">RESEARCH</span>
          <span class="title">News briefing</span>
          <span class="desc">headlines from your feeds</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="Search the web for ">
          <span class="mono cat">RESEARCH</span>
          <span class="title">Web search</span>
          <span class="desc">live sources</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="Read this page and summarize it: ">
          <span class="mono cat">RESEARCH</span>
          <span class="title">Read any page</span>
          <span class="desc">URL to clean text</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="What do you remember about me?">
          <span class="mono cat">KNOWLEDGE</span>
          <span class="title">Memory</span>
          <span class="desc">remembers across sessions</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="Search my documents for ">
          <span class="mono cat">KNOWLEDGE</span>
          <span class="title">Documents</span>
          <span class="desc">semantic search over your files</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="List your installed skills.">
          <span class="mono cat">KNOWLEDGE</span>
          <span class="title">Skills</span>
          <span class="desc">installable playbooks</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="What's on my todo list?">
          <span class="mono cat">LIFE</span>
          <span class="title">Todos & notes</span>
          <span class="desc">persistent lists</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="Remind me to ">
          <span class="mono cat">LIFE</span>
          <span class="title">Reminders</span>
          <span class="desc">with push notifications</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="Schedule a daily digest at 9am.">
          <span class="mono cat">LIFE</span>
          <span class="title">Scheduled agents</span>
          <span class="desc">cron-driven routines</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="Create an automation that ">
          <span class="mono cat">LIFE</span>
          <span class="title">Automations</span>
          <span class="desc">when/then rules</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="Check my recent email.">
          <span class="mono cat">CONNECT</span>
          <span class="title">Gmail</span>
          <span class="desc">read inbox, draft replies</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="What's on my calendar?">
          <span class="mono cat">CONNECT</span>
          <span class="title">Calendar</span>
          <span class="desc">read and create events</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="What tasks do I have?">
          <span class="mono cat">CONNECT</span>
          <span class="title">Tasks</span>
          <span class="desc">list and add</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="What's the weather?">
          <span class="mono cat">SYSTEM</span>
          <span class="title">Weather</span>
          <span class="desc">open-meteo, no key</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="Run some code to ">
          <span class="mono cat">SYSTEM</span>
          <span class="title">Run code</span>
          <span class="desc">opt-in JS sandbox</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="Make me a quiz about ">
          <span class="mono cat">SYSTEM</span>
          <span class="title">Quiz me</span>
          <span class="desc">playable, any topic</span>
          <span class="arrow">&#10142;</span>
        </button><button class="role-card tool-card" data-seed="Show my usage for the last 30 days.">
          <span class="mono cat">SYSTEM</span>
          <span class="title">Backup & usage</span>
          <span class="desc">json export, 30-day stats</span>
          <span class="arrow">&#10142;</span>
        </button>
    </div>
  </div>
</section>

<!-- ============ ABOUT ============ -->
<section class="view page" id="view-about" style="background:#030303;">
  <div class="chat-shell">
    <aside class="chat-sidebar" id="ph-history-strip"></aside>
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


<!-- ============ ALL SESSIONS OVERLAY (JARVIS) ============ -->
<div class="overlay projects-overlay" id="sessionsOverlay">
  <div class="projects-head">
    <h2 class="display">All sessions</h2>
    <h2 class="display dim" id="sessionCount">0 sessions</h2>
  </div>
  <div class="projects-list" id="sessionsList"></div>
</div>

<!-- ============ BOTTOM CHROME ============ -->
<div class="chrome-bottom">
  <div class="view-toggles">
    <button class="grid-btn" id="gridBtn" aria-label="All projects">
      <svg viewBox="0 0 20 20"><rect x="2" y="2" width="6.4" height="6.4" rx="1.6"/><rect x="11.6" y="2" width="6.4" height="6.4" rx="1.6"/><rect x="2" y="11.6" width="6.4" height="6.4" rx="1.6"/><rect x="11.6" y="11.6" width="6.4" height="6.4" rx="1.6"/></svg>
    </button>
    <button class="burger-btn" id="burgerBtn" aria-label="Menu">
      <i></i><i></i><i></i>
    </button>
  </div>

  <nav class="pill-nav" id="pillNav">
    <span class="nav-indicator"></span>
    <a href="#/work" data-nav="work" class="active">Tools</a>
    <a href="#/about" data-nav="about">Chat</a>
    <a href="/phantom/settings" data-nav="careers">Settings</a>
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

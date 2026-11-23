/* ============================================================
   PHANTOM® clone — gallery engine, router, chrome behaviour
   ============================================================ */
"use strict";

/* ---------------- Card data (pulled from the reference) ---------------- */
const C = (img, w, h, client, title, year, tags) => ({ img: `assets/${img}.jpg`, w, h, client, title, year, tags });

const ROW1 = [ // portrait / square
  C("w_sleepy",      290, 210, "BUMBLE",      "SLEEPY GIRL",            "2024", ["COMMUNICATION","CAMPAIGN","SOCIAL","3D"]),
  C("w_data",        205, 205, "GOOGLE",      "DATA & AI TRENDS",       "2024", ["EXPERIENCE","WEBSITE","AI"]),
  C("w_discover",    196, 200, "DIAGEO",      "FOLLOW YOUR FLAVOUR",    "2025", ["EXPERIENCE","SOCIAL","GAME"]),
  C("w_casamigos",   205, 200, "DIAGEO",      "CASAMIGOS WORLD CUP",    "2026", ["EXPERIENCE","AI","3D"]),
  C("w_amigos",      280, 240, "DIAGEO",      "THE AMIGOS BOTTLE",      "2025", ["EXPERIENCE","PHYSICAL","EVENT"]),
  C("w_leaves",      160, 185, "DIAGEO",      "DON JULIO WORLD CLASS",  "2025", ["COMMUNICATION","AI","EVENT"]),
  C("w_judas2",      190, 185, "JUDAS PRIEST","FIREPOWER",              "2018", ["EXPERIENCE","WEBSITE","SOCIAL"]),
  C("w_petra",       200, 215, "GOOGLE",      "PETRA",                  "2021", ["EXPERIENCE","WEBSITE","AI"]),
  C("w_amigos2",     172, 185, "DIAGEO",      "THE AMIGOS BOTTLE",      "2025", ["EXPERIENCE","PHYSICAL","EVENT"]),
  C("w_pin",         140, 130, "GOOGLE",      "PIXEL EARTH",            "2022", ["EXPERIENCE","3D","MOTION"]),
  C("w_exterm",      195, 118, "SKY",         "EX-TERMINATOR",          "2022", ["COMMUNICATION","MOTION","CAMPAIGN"]),
  C("w_sky",         185, 190, "DIAGEO",      "SMIRNOFF OFF-PREMISE",   "2022", ["COMMUNICATION","ILLUSTRATION","AI"]),
  C("w_monster",     172, 195, "GOOGLE",      "MONSTER MASH",           "2021", ["COMMUNICATION","ILLUSTRATION","CAMPAIGN"]),
  C("w_buds",        218, 190, "GOOGLE",      "PIXEL BUDS PRO",         "2022", ["COMMUNICATION","ILLUSTRATION","CAMPAIGN"]),
];

const ROW2 = [ // landscape / mixed
  C("w_letters",     200, 190, "GOOGLE",     "LETTERS FROM THE FUTURE",        "2022", ["EXPERIENCE","AI","WEBSITE"]),
  C("w_connect",     192, 110, "GOOGLE",     "MOUNTAIN VIEW VISITOR EXPERIENCE","2023", ["EXPERIENCE","WEBSITE","CAMPAIGN"]),
  C("w_magic",       186, 110, "GOOGLE",     "10 WEEKS OF MAGIC",              "2023", ["EXPERIENCE","WEBSITE","CAMPAIGN"]),
  C("w_remarkable2", 125, 130, "GOOGLE",     "#I AM REMARKABLE",               "2018", ["COMMUNICATION","WEBSITE","BRAND"]),
  C("w_youtube",     180, 195, "YOUTUBE",    "BRAND STANDARDS",                "2018", ["EXPERIENCE","WEBSITE","3D"]),
  C("w_rackets",     180, 172, "GOOGLE",     "KICK WITH PIXEL",                "2024", ["EXPERIENCE","GAME","3D"]),
  C("w_pack15",      155, 158, "YOUTUBE",    "15 YEARS OF YOUTUBE",            "2020", ["EXPERIENCE","WEBSITE","CAMPAIGN"]),
  C("w_magicwide",   275, 140, "GOOGLE",     "10 WEEKS OF MAGIC",              "2023", ["EXPERIENCE","WEBSITE","CAMPAIGN"]),
  C("w_pixeldesk",   355, 178, "GOOGLE",     "PIXEL 10 PRO",                   "2025", ["COMMUNICATION","OOH","BRAND"]),
  C("w_monitor",     172, 158, "GOOGLE",     "TRANSFORMING BUSINESS",          "2024", ["COMMUNICATION","GAME","AI"]),
  C("w_whisky",      172, 158, "DIAGEO",     "JOHNNIE WALKER BLUE LABEL",      "2025", ["EXPERIENCE","PHYSICAL","3D"]),
  C("w_origami",     185, 140, "GOOGLE",     "ORIGAMI HERON",                  "2024", ["COMMUNICATION","CAMPAIGN","SOCIAL"]),
  C("w_gta",         150, 180, "ROCKSTAR",   "GTA VI — VICE CITY",             "2025", ["COMMUNICATION","SOCIAL","GAME"]),
  C("w_hunt",        155,  85, "BUMBLE",     "WHAT SHOULD WE HUNT",            "2021", ["COMMUNICATION","CAMPAIGN","SOCIAL"]),
  C("w_opportunities",138,100,"GOOGLE",    "GROW WITH GOOGLE",               "2021", ["COMMUNICATION","CAMPAIGN","AI"]),
  C("w_nandos",      155,  85, "NANDO'S",    "CHEEKY LITTLE EXTRA",            "2022", ["COMMUNICATION","CAMPAIGN","SOCIAL"]),
  C("w_ghost",       110, 180, "PHANTOM",    "PHANTOM GHOST",                  "2024", ["EXPERIENCE","3D","AI"]),
  C("w_car2",        165, 108, "RENAULT",    "YELLOW CAB RIDE",                "2023", ["COMMUNICATION","CAMPAIGN","SOCIAL"]),
  C("w_sleepy2",     135, 115, "BUMBLE",     "SLEEPY GIRL",                    "2024", ["COMMUNICATION","CAMPAIGN","SOCIAL"]),
];

const ROW3 = [ // mixed, sits mostly below the fold
  C("w_hacker",      135, 145, "SKYSCANNER",  "ULTIMATE TRAVEL HACKER",  "2024", ["COMMUNICATION","CAMPAIGN","SOCIAL"]),
  C("w_captain",     420, 120, "GOOGLE",      "CAPTAIN G",               "2024", ["COMMUNICATION","BRAND","POSITIONING"]),
  C("w_bluegrad",    195, 120, "GOOGLE",      "KIWI AI VISION",          "2025", ["EXPERIENCE","3D","MOTION"]),
  C("w_crest",       138, 158, "YOUTUBE",     "CREATIVE COMMUNITY",      "2023", ["EXPERIENCE","GAME","EXPERIENTIAL"]),
  C("w_arcade",      128, 135, "YOUTUBE",     "SHORTS ARCADE",           "2023", ["EXPERIENCE","3D","GAMING"]),
  C("w_tablet",      198, 150, "GOOGLE",      "AI ARCHITECT STORY",      "2024", ["EXPERIENCE","3D","AI"]),
  C("w_aicompass",   178, 188, "FINANCIAL TIMES","AI COMPASS",           "2024", ["EXPERIENCE","WEBSITE","CONTENT"]),
  C("w_discover2",   145, 142, "DIAGEO",      "THE SUN SEEKER",          "2025", ["EXPERIENCE","PHYSICAL","3D"]),
  C("w_heart",       100, 135, "Netflix",     "BODIES",                  "2022", ["COMMUNICATION","CAMPAIGN","SOCIAL"]),
  C("w_judas",       215, 185, "JUDAS PRIEST","FIREPOWER TOUR",          "2018", ["EXPERIENCE","WEBSITE","SOCIAL"]),
  C("w_newsphone",   164, 196, "GOOGLE",      "PHOTOS FRAMES",           "2021", ["EXPERIENCE","3D","CONTENT"]),
  C("w_origami2",    170, 158, "GOOGLE",      "SLEEPY GIRL",             "2024", ["COMMUNICATION","CAMPAIGN","SOCIAL"]),
  C("w_pack15b",     130, 145, "YOUTUBE",     "15 YEARS",                "2020", ["EXPERIENCE","WEBSITE","CAMPAIGN"]),
  C("w_screens",     205, 105, "DIAGEO",      "PINT PROTECTION",         "2024", ["EXPERIENCE","BRAND","FILM"]),
  C("w_car",         155, 165, "SKY",         "YELLOW CAR",              "2022", ["COMMUNICATION","CAMPAIGN","SOCIAL"]),
  C("w_photos",      150, 105, "GOOGLE",      "PHOTOS",                  "2021", ["EXPERIENCE","3D","CONTENT"]),
  C("w_pink",        175,  90, "PINT PROTECTION","ERASE YOUR EXS",       "2024", ["EXPERIENCE","BRAND","FILM"]),
];

/* ---------------- All projects list (93) ---------------- */
const PROJECTS = [
  [2026, [
    ["Casamigos World Cup 2026", ["EXPERIENCE","AI","3D","MOTION"], "Diageo"],
    ["Free Spirits Center", ["EXPERIENCE","3D","MOTION","WEBSITE"], "Sony Music"],
    ["Powering Purpose", ["EXPERIENCE","WEBSITE"], "Monocle"],
    ["Transforming Business", ["COMMUNICATION","GAME","AI","FILM"], "Financial Times"],
    ["Google Visitor Experience Guide", ["EXPERIENCE","PHYSICAL","EVENT","TOOL"], "Google"],
  ]],
  [2025, [
    ["Season's Treatings", ["EXPERIENCE","3D","AI","SOCIAL"], "Phantom"],
    ["Stranger Things Walking Tour", ["EXPERIENCE","3D","EVENT","EXPERIENTIAL"], "Netflix"],
    ["Casamigos Global Travel", ["COMMUNICATION","ILLUSTRATION","3D","CAMPAIGN"], "Diageo"],
    ["Brand Standards", ["EXPERIENCE","WEBSITE","3D","CMS"], "YouTube"],
    ["Pixel For Travel", ["COMMUNICATION","ILLUSTRATION","CAMPAIGN"], "Google"],
    ["Don Julio World Class", ["COMMUNICATION","AI","EVENT"], "Diageo"],
    ["Google Cloud BigQuery", ["COMMUNICATION","SOCIAL","CAMPAIGN","MOTION"], "Google"],
    ["AI Quests", ["PRODUCT","CAMPAIGN","CONTENT","GAME"], "Google"],
    ["Pixel Singapore Takeover", ["COMMUNICATION","OOH","BRAND","CAMPAIGN"], "Google"],
    ["Virtual Try-On", ["EXPERIENCE","TOOL","CAMPAIGN","EXPERIENTIAL"], "Loop Earplugs"],
    ["Doja Cat: Click", ["EXPERIENCE","WEBSITE","3D","EXPERIENTIAL"], "Sony Music"],
    ["Johnnie Walker Festive Greetings", ["EXPERIENCE","PHYSICAL","3D","EXPERIENTIAL"], "Diageo"],
    ["G-STAR Korea", ["EXPERIENCE","CAMPAIGN","EVENT","EXPERIENTIAL"], "Google"],
    ["The Amigos Bottle", ["EXPERIENCE","PHYSICAL","EVENT","AI"], "Diageo"],
    ["Snap[Back] To The Year 2000", ["EXPERIENCE","SOCIAL","3D","AD"], "Smirnoff"],
    ["Crafted For Dad", ["EXPERIENCE","OOH","PHYSICAL","AI"], "Diageo"],
    ["That Rightmove Filter", ["EXPERIENCE","AI","APPLICATION","CAMPAIGN"], "Rightmove"],
    ["Bridget Jones OOH", ["COMMUNICATION","OOH","CAMPAIGN"], "NBC Universal"],
    ["Alter Ego", ["EXPERIENCE","WEBSITE","SOCIAL","CONTENT"], "Sony Music"],
  ]],
  [2024, [
    ["AI Compass", ["EXPERIENCE","WEBSITE","CONTENT","TOOL"], "Financial Times"],
    ["Diamond Valley", ["EXPERIENCE","GAME","EVENT"], "Google"],
    ["Data & AI Trends", ["EXPERIENCE","WEBSITE","AI","POSITIONING"], "Google"],
    ["Sleepy Girl", ["COMMUNICATION","CAMPAIGN","SOCIAL","3D"], "Bumble"],
    ["Stop And Search", ["COMMUNICATION","CAMPAIGN","CONTENT","PHYSICAL"], "Phantom"],
    ["Kick With Pixel", ["EXPERIENCE","GAME","3D","APPLICATION"], "Google"],
    ["Zedd In The Park", ["EXPERIENCE","GAME","3D","APPLICATION"], "Google"],
    ["Letters From The Future", ["EXPERIENCE","AI","WEBSITE","CONTENT"], "Google.org"],
    ["Aurora: What Happened To The Heart?", ["COMMUNICATION","CAMPAIGN","SOCIAL","FOOH"], "Universal Music Group"],
    ["Pint Protection", ["EXPERIENCE","BRAND","FILM","MOTION"], "Yonder"],
    ["Agency Excellence Awards", ["PRODUCT","WEBSITE","PLATFORM","APPLICATION"], "Google"],
    ["Explore Everywhere", ["COMMUNICATION","POSITIONING","CAMPAIGN","MOTION"], "Skyscanner"],
    ["Be My Boo", ["PRODUCT","AI","CAMPAIGN","SOCIAL"], "Phantom"],
    ["AlloyDB", ["COMMUNICATION","CONTENT","MOTION","SOCIAL"], "Google"],
    ["Rcade", ["EXPERIENCE","3D","CONTENT","MOTION"], "Revolut"],
    ["A Blend Of Artistry", ["EXPERIENCE","3D","AI","BRAND"], "Diageo"],
    ["Footboo", ["PRODUCT","AI","CAMPAIGN","SOCIAL"], "Phantom"],
  ]],
  [2023, [
    ["Erase Your Ex", ["COMMUNICATION","MOTION","WEBSITE"], "Photoroom"],
    ["Follow Your Flavour", ["EXPERIENCE","SOCIAL","GAME","CONTENT"], "Diageo"],
    ["Business Resilience", ["EXPERIENCE","CONTENT","MOTION","ILLUSTRATION"], "Financial Times"],
    ["Monumental Beanies", ["COMMUNICATION","CONTENT","CAMPAIGN","3D"], "Sundays"],
    ["Mountain View Visitor Experience", ["EXPERIENCE","MOTION","WEBSITE","BRAND"], "Google"],
    ["Ultimate Travel Hacker", ["COMMUNICATION","CAMPAIGN","SOCIAL","CONTENT"], "Skyscanner"],
    ["Home Truths", ["EXPERIENCE","WEBSITE","3D","GAME"], "Financial Times"],
    ["Help My AI", ["COMMUNICATION","CAMPAIGN","SOCIAL","FILM"], "Whisk"],
    ["Ghosts Of Christmas Cards", ["PRODUCT","AI","CAMPAIGN","SOCIAL"], "Phantom"],
    ["Smirnoff Generator", ["PRODUCT","AI","TOOL"], "Diageo"],
    ["You Will See Us", ["COMMUNICATION","CAMPAIGN","BRAND","SOCIAL"], "UVU"],
    ["Puffer AW23", ["COMMUNICATION","CAMPAIGN","BRAND","SOCIAL"], "Superdry"],
    ["Partner Summit", ["COMMUNICATION","PHYSICAL","CONTENT","MOTION"], "Google"],
    ["Navigator Tools", ["PRODUCT","WEBSITE","TOOL","POSITIONING"], "Google"],
  ]],
  [2022, [
    ["Festive Fiends", ["EXPERIENCE","WEBSITE","3D","AI"], "Phantom"],
    ["Extra Hot Drop", ["COMMUNICATION","CAMPAIGN","SOCIAL","PHOTOGRAPHY"], "Nando's"],
    ["Motion Identity", ["COMMUNICATION","BRAND","CONTENT","MOTION"], "Inessa"],
    ["PERinaise", ["COMMUNICATION","FILM","CAMPAIGN"], "Nando's"],
    ["Shopper Hopper", ["EXPERIENCE","GAME","PHYSICAL","3D"], "Google"],
    ["Think Football", ["EXPERIENCE","GAME","EXPERIENTIAL","CONTENT"], "YouTube"],
    ["Climate Journey", ["EXPERIENCE","3D","CONTENT","MOTION"], "Sweep"],
  ]],
  [2021, [
    ["15 Years", ["EXPERIENCE","WEBSITE","CAMPAIGN","GAME"], "Zendesk"],
    ["PERi-Llucinations", ["COMMUNICATION","CAMPAIGN","AD","CONTENT"], "Nando's"],
    ["10 Weeks Of Magic", ["EXPERIENCE","WEBSITE","CAMPAIGN","CONTENT"], "Google"],
    ["Build Your Legend", ["EXPERIENCE","CAMPAIGN","WEBSITE","PHYSICAL"], "Google"],
    ["The Museum Of Annoying Experiences", ["EXPERIENCE","WEBSITE","GAME","CONTENT"], "Zendesk"],
    ["Everyday Robots", ["COMMUNICATION","BRAND","POSITIONING","CONTENT"], "Google"],
    ["XXIM Records", ["EXPERIENCE","WEBSITE","BRAND","CONTENT"], "Sony Music"],
    ["Doja Cat: Planet Her", ["EXPERIENCE","WEBSITE","CONTENT","MOTION"], "Sony Music"],
    ["Own The Blank Page", ["COMMUNICATION","BRAND","POSITIONING","CONTENT"], "Alamy"],
  ]],
  [2020, [
    ["Doja Cat: Juicy Fruit", ["EXPERIENCE","WEBSITE","ILLUSTRATION","MOTION"], "Sony Music"],
    ["Looking Beyond", ["EXPERIENCE","PHYSICAL","CONTENT","AR"], "Google"],
    ["London Grammar: Moodmix", ["EXPERIENCE","WEBSITE","SOCIAL","CONTENT"], "Sony Music"],
    ["Depop Blog", ["EXPERIENCE","WEBSITE","CONTENT"], "Depop"],
    ["Now Try And Think About Something Else", ["COMMUNICATION","CAMPAIGN","SOCIAL","FILM"], "Nando's"],
    ["Hotel Insights", ["PRODUCT","WEBSITE","TOOL","POSITIONING"], "Google"],
    ["10 Years Of One Direction", ["EXPERIENCE","WEBSITE","CAMPAIGN","CONTENT"], "Sony Music"],
    ["Growth Stage", ["COMMUNICATION","BRAND","POSITIONING","CONTENT"], "LG"],
    ["It's Movie Night", ["COMMUNICATION","BRAND","POSITIONING","CONTENT"], "NBC Universal"],
    ["Ancient Greeks", ["EXPERIENCE","MOTION","EXPERIENTIAL","3D"], "Auckland Museum"],
    ["Octopus", ["PRODUCT","WEBSITE","TOOL","CMS"], "Google"],
  ]],
  [2019, [
    ["Pinballer", ["EXPERIENCE","PHYSICAL","AI","GAME"], "Zendesk"],
    ["Bring Me The Horizon: Amo In Colour", ["EXPERIENCE","WEBSITE","PHYSICAL","CAMPAIGN"], "Sony Music"],
  ]],
  [2018, [
    ["Judas Priest: Firepower", ["EXPERIENCE","WEBSITE","SOCIAL","3D"], "Sony Music"],
    ["#I AM REMARKABLE", ["COMMUNICATION","WEBSITE","BRAND","SOCIAL"], "Google"],
    ["Haunting London", ["COMMUNICATION","CAMPAIGN","SOCIAL","3D"], "Phantom"],
    ["Online Safety", ["COMMUNICATION","CAMPAIGN","AD","MOTION"], "Google"],
    ["Rick Ross: Born To Drive", ["EXPERIENCE","SOCIAL","GAME","MOTION"], "Sony Music"],
  ]],
  [2017, [
    ["Qibla Finder", ["EXPERIENCE","WEBSITE","TOOL"], "Google"],
    ["Petra", ["EXPERIENCE","WEBSITE","AR"], "Google"],
    ["Market Finder", ["PRODUCT","POSITIONING","ILLUSTRATION","CONTENT"], "Google"],
  ]],
  [2016, [
    ["Mont Blanc", ["EXPERIENCE","VR","WEBSITE"], "Google"],
  ]],
];

/* ============================================================
   GALLERY ENGINE — InfiniteGrid component system (WebGL)
   Same API as the <InfiniteGrid> Vue component:
   new InfiniteGrid(container, cardData, options) + tilesloaded
   ============================================================ */
const cardData = [...ROW1, ...ROW2, ...ROW3].map((c) => ({
  title: c.title,
  badge: c.year,
  image: c.img,
  description: c.client + " — " + c.title,
  tags: c.tags,
  date: c.year,
}));

/* options — mirrors the component's props/defaults, adapted to the viewport */
function computeGridOptions() {
  const aspect = innerWidth / Math.max(innerHeight, 1);
  const portrait = aspect < 1;
  return {
    gridCols: portrait ? 3 : 6,
    gridRows: portrait ? 5 : 4,
    tileSize: 2,
    baseCameraZ: 11 * Math.min(2.1, Math.max(1, 1.78 / aspect)),
    driftSpeed: 0.34,
    fov: 45,
    postProcessParams: {
      distortionIntensity: -0.22,
      vignetteDarkness: 0.42,
    },
  };
}

const gridHost = document.getElementById("gridHost");
const gridWrap = document.getElementById("gridWrap");
const gridLoading = document.getElementById("gridLoading");

let grid = null;
try {
  grid = new InfiniteGrid(gridHost, cardData, computeGridOptions());
} catch (err) {
  console.error("InfiniteGrid failed:", err);
}
window.__grid = grid; /* debug handle */

/* keep grid composition in step with the viewport (rotate / resize) */
addEventListener("resize", () => {
  if (!grid || !grid.gl) return;
  const o = computeGridOptions();
  grid.o.gridCols = o.gridCols;
  grid.o.gridRows = o.gridRows;
  grid.o.baseCameraZ = o.baseCameraZ;
  grid.cam.zTarget = o.baseCameraZ;
});

if (grid) {
  grid.addEventListener("tilesloaded", () => {
    gridLoading.classList.add("done");
  });
}

/* ============================================================
   ROUTER — work / about / careers
   ============================================================ */
const VIEWS = { work: "view-work", about: "view-about", careers: "view-careers" };
const pillNav = document.getElementById("pillNav");
const indicator = pillNav.querySelector(".nav-indicator");

function moveIndicator() {
  const active = pillNav.querySelector("a.active");
  if (!active) return;
  indicator.style.left = active.offsetLeft + "px";
  indicator.style.width = active.offsetWidth + "px";
}

function route() {
  let name = (location.hash.replace("#/", "") || "work").split("?")[0];
  if (!VIEWS[name]) name = "work";
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  document.getElementById(VIEWS[name]).classList.add("active");
  document.querySelectorAll("[data-nav]").forEach(a => {
    a.classList.toggle("active", a.dataset.nav === name);
  });
  moveIndicator();
  if (name !== "work") closeProjects();
  if (grid) grid.setRunning(name === "work");
  document.getElementById(VIEWS[name]).scrollTop = 0;
}
addEventListener("hashchange", route);

/* ============================================================
   CHROME — clocks, sound, cookie, overlays
   ============================================================ */
function tzLabel(tz) {
  const off = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" })
    .formatToParts(new Date()).find(p => p.type === "timeZoneName").value;
  return off.replace("GMT", "GMT+").replace("GMT+", "GMT+").replace(/GMT\+$/, "GMT+0");
}
function tzOffsetLabel(tz) {
  const d = new Date();
  const loc = new Date(d.toLocaleString("en-US", { timeZone: tz }));
  const utc = new Date(d.toLocaleString("en-US", { timeZone: "UTC" }));
  const hrs = Math.round((loc - utc) / 36e5);
  return "GMT" + (hrs >= 0 ? "+" : "") + hrs;
}
function tickClocks() {
  const now = new Date();
  const f = (tz) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(now);
  document.getElementById("ldnTime").textContent = f("Europe/London");
  document.getElementById("aukTime").textContent = f("Pacific/Auckland");
  document.getElementById("ldnTz").textContent = tzOffsetLabel("Europe/London");
  document.getElementById("aukTz").textContent = tzOffsetLabel("Pacific/Auckland");
}
tickClocks(); setInterval(tickClocks, 1000);

/* sound */
const soundToggle = document.getElementById("soundToggle");
soundToggle.addEventListener("click", () => {
  const on = soundToggle.classList.toggle("on");
  document.getElementById("soundState").textContent = on ? "ON" : "OFF";
});

/* cookie */
const cookieCard = document.getElementById("cookieCard");
if (localStorage.getItem("phantom-consent")) cookieCard.classList.add("hide");
document.getElementById("cookieAccept").addEventListener("click", () => {
  localStorage.setItem("phantom-consent", "accept"); cookieCard.classList.add("hide");
});
document.getElementById("cookieDecline").addEventListener("click", () => {
  localStorage.setItem("phantom-consent", "decline"); cookieCard.classList.add("hide");
});

/* all-projects overlay */
const projectsOverlay = document.getElementById("projectsOverlay");
document.getElementById("projectsList").innerHTML = PROJECTS.map(([year, rows]) =>
  `<div class="proj-year">${year}</div>` + rows.map(([title, tags, client]) =>
    `<div class="proj-row">
       <span class="p-title">${title}</span>
       <span class="p-tags">${tags.map(t => `<i class="tag">${t}</i>`).join("")}</span>
       <span class="p-client">${client}</span>
     </div>`).join("")
).join("");

function openProjects() { projectsOverlay.scrollTop = 0; projectsOverlay.classList.add("open"); }
function closeProjects() { projectsOverlay.classList.remove("open"); }
/* grid + burger (menu) — both open the full project index */
document.getElementById("gridBtn").addEventListener("click", () =>
  projectsOverlay.classList.toggle("open"));
document.getElementById("burgerBtn").addEventListener("click", () =>
  projectsOverlay.classList.add("open"));
projectsOverlay.addEventListener("click", (e) => {
  if (e.target === projectsOverlay || e.target.closest(".projects-head")) closeProjects();
});
addEventListener("keydown", (e) => { if (e.key === "Escape") closeProjects(); });

/* about tabs */
const aboutTabs = document.getElementById("aboutTabs");
const tabInd = aboutTabs.querySelector(".tab-indicator");
function moveTabInd() {
  const a = aboutTabs.querySelector(".tab.active");
  tabInd.style.left = a.offsetLeft + "px";
  tabInd.style.width = a.offsetWidth + "px";
}
aboutTabs.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", () => {
  aboutTabs.querySelectorAll(".tab").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  moveTabInd();
  const approach = btn.dataset.tab === "approach";
  document.getElementById("agencyBody").hidden = approach;
  document.getElementById("approachPanel").hidden = !approach;
  document.getElementById("heroKicker").textContent = approach ? "APPROACH" : "AGENCY";
  document.getElementById("heroHeadline").innerHTML = approach
    ? 'PRODUCT<br>MINDED AND<br>PROCESS&nbsp;DRIVEN<span class="reg">®</span>'
    : 'TECHNOLOGY<br>FOCUSED AND<br>CREATIVELY&nbsp;DRIVEN<span class="reg">®</span>';
}));

/* ---------------- boot ---------------- */
route();
addEventListener("resize", moveIndicator);
addEventListener("load", () => { moveIndicator(); moveTabInd(); });
moveIndicator();
moveTabInd();
setTimeout(() => { moveIndicator(); moveTabInd(); }, 100);

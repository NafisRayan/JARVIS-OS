"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { groupSessions, type Msg } from "./phantomHelpers";
import PhantomChat from "./PhantomChat";
import { PHANTOM_MARKUP } from "./phantomMarkup";

type Bootstrap = {
  messages: Msg[];
  model: string;
  visionCapable: boolean;
  cloudStt: boolean;
  storageError?: boolean;
};

/* Pill nav mapping (user's spec):
   Work   = all features/tools (WebGL grid of tool tiles)
   About  = chat history + chat
   Careers = SYSTEM page (quick links, runtime)                    */
const VIEWS: Record<string, string> = {
  work: "view-work",
  about: "view-about",
  careers: "view-careers",
};

export default function PhantomClient({ bootstrap }: { bootstrap: Bootstrap }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [chatRoot, setChatRoot] = useState<HTMLElement | null>(null);
  const [soundOn, setSoundOn] = useState(false);

  /* ---------- inject clone DOM + port app.js behaviors 1:1 ---------- */
  useEffect(() => {
    const root = rootRef.current;
    if (!root || root.dataset.booted) return;
    root.dataset.booted = "1";
    root.innerHTML = PHANTOM_MARKUP;

    let latestMessages: Msg[] = bootstrap.messages;

    /* ---- Tools landing: greeting + feature cards (seed → chat) ---- */
    const setToolsGreet = () => {
      const h = new Date().getHours();
      const el = root.querySelector("#toolsGreet");
      if (el) el.textContent = h < 12 ? "Good morning, sir" : h < 18 ? "Good afternoon, sir" : "Good evening, sir";
    };
    setToolsGreet();
    root.querySelectorAll<HTMLElement>("#toolsCards .tool-card").forEach((card) => {
      card.addEventListener("click", () => {
        window.dispatchEvent(new CustomEvent("phantom-seed", { detail: card.dataset.seed ?? "" }));
        location.hash = "#/about";
      });
    });

    /* ---- router: work / about / careers ---- */
    const pillNav = root.querySelector<HTMLElement>("#pillNav")!;
    const indicator = pillNav.querySelector<HTMLElement>(".nav-indicator")!;
    const moveIndicator = () => {
      const active = pillNav.querySelector("a.active") as HTMLElement | null;
      if (!active) return;
      indicator.style.left = `${active.offsetLeft}px`;
      indicator.style.width = `${active.offsetWidth}px`;
    };
    const route = () => {
      let name = (location.hash.replace("#/", "") || "work").split("?")[0];
      if (!VIEWS[name]) name = "work";
      root.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
      root.querySelector(`#${VIEWS[name]}`)?.classList.add("active");
      root.querySelectorAll("[data-nav]").forEach((a) => {
        a.classList.toggle("active", (a as HTMLElement).dataset.nav === name);
      });
      moveIndicator();
      if (name !== "about") closeSessions();
      const view = root.querySelector(`#${VIEWS[name]}`);
      if (view) view.scrollTop = 0;
    };
    addEventListener("hashchange", () => route());

    /* ---- clocks ---- */
    const tzOffsetLabel = (tz: string) => {
      const d = new Date();
      const loc = new Date(d.toLocaleString("en-US", { timeZone: tz }));
      const utc = new Date(d.toLocaleString("en-US", { timeZone: "UTC" }));
      const hrs = Math.round((loc.getTime() - utc.getTime()) / 36e5);
      return `GMT${hrs >= 0 ? "+" : ""}${hrs}`;
    };
    const tickClocks = () => {
      const now = new Date();
      const f = (tz: string) =>
        new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(now);
      const set = (id: string, v: string) => {
        const el = root.querySelector(id);
        if (el) el.textContent = v;
      };
      set("#ldnTime", f("Europe/London"));
      set("#aukTime", f("Pacific/Auckland"));
      set("#ldnTz", tzOffsetLabel("Europe/London"));
      set("#aukTz", tzOffsetLabel("Pacific/Auckland"));
    };
    tickClocks();
    const clockTimer = setInterval(tickClocks, 1000);

    /* ---- SOUND toggle ↔ chat TTS mute ---- */
    const soundToggle = root.querySelector<HTMLElement>("#soundToggle")!;
    const soundState = root.querySelector<HTMLElement>("#soundState")!;
    const onSound = () => {
      const on = soundToggle.classList.toggle("on");
      soundState.textContent = on ? "ON" : "OFF";
      setSoundOn(on);
    };
    soundToggle.addEventListener("click", onSound);

    /* ---- cookie card ---- */
    const cookieCard = root.querySelector<HTMLElement>("#cookieCard")!;
    if (localStorage.getItem("phantom-consent")) cookieCard.classList.add("hide");
    root.querySelector("#cookieAccept")?.addEventListener("click", () => {
      localStorage.setItem("phantom-consent", "accept");
      cookieCard.classList.add("hide");
    });
    root.querySelector("#cookieDecline")?.addEventListener("click", () => {
      localStorage.setItem("phantom-consent", "decline");
      cookieCard.classList.add("hide");
    });

    /* ---- chat history: sidebar form (Chat view) + list form (overlay) ---- */
    const sessionsOverlay = root.querySelector<HTMLElement>("#sessionsOverlay")!;
    const historySidebar = root.querySelector<HTMLElement>("#ph-history-strip")!;
    const fillSessions = () => {
      const sessions = groupSessions(latestMessages);
      const count = root.querySelector<HTMLElement>("#sessionCount")!;
      count.textContent = `${sessions.length} session${sessions.length === 1 ? "" : "s"}`;

      const list = root.querySelector<HTMLElement>("#sessionsList")!;
      if (!sessions.length) {
        list.innerHTML =
          '<div class="proj-row"><span class="p-title">No sessions yet — open Chat and say something.</span></div>';
      } else {
        const byDay = new Map<string, number[]>();
        sessions.forEach((s, i) => {
          const last = s.messages[s.messages.length - 1] as { createdAt?: string } | undefined;
          const day =
            typeof last?.createdAt === "string" && !isNaN(Date.parse(last.createdAt))
              ? last.createdAt.slice(0, 10)
              : "UNDATED";
          if (!byDay.has(day)) byDay.set(day, []);
          byDay.get(day)!.push(i);
        });
        list.innerHTML = [...byDay.entries()]
          .map(
            ([day, idxs]) =>
              `<div class="proj-year">${day}</div>` +
              idxs
                .map(
                  (i) =>
                    `<div class="proj-row" data-idx="${i}">
                      <span class="p-title">${(sessions[i].title || "Untitled").replace(/</g, "&lt;")}</span>
                      <span class="p-tags"><i class="tag">${sessions[i].messages.length} MSG</i>${
                        i === 0 ? '<i class="tag">LATEST</i>' : ""
                      }</span>
                      <span class="p-client">SESSION</span>
                    </div>`,
                )
                .join(""),
          )
          .join("");
        list.querySelectorAll<HTMLElement>(".proj-row").forEach((row) => {
          row.addEventListener("click", () => {
            const s = groupSessions(latestMessages)[Number(row.dataset.idx)];
            if (!s) return;
            window.dispatchEvent(new CustomEvent("phantom-open-session", { detail: s }));
            location.hash = "#/about";
          });
        });
      }

      // sidebar form: NEW SESSION + RECENT list (classic chat-app structure)
      const esc = (t: string) => t.replace(/</g, "&lt;").replace(/&/g, "&amp;");
      historySidebar.innerHTML =
        '<button class="chat-newbtn" id="ph-newchat">+ NEW SESSION</button>' +
        '<span class="chat-sidelabel">RECENT</span>' +
        (sessions.length
          ? sessions
              .map(
                (s, i) =>
                  `<button class="chat-sidlink${i === 0 ? " active" : ""}" data-idx="${i}" title="${esc(
                    s.title || "Untitled",
                  )}">${esc(s.title || "Untitled")}</button>`,
              )
              .join("")
          : '<span class="chat-sidmeta">NO SESSIONS YET</span>');
      historySidebar.querySelector("#ph-newchat")?.addEventListener("click", () => {
        window.dispatchEvent(new CustomEvent("phantom-new-session"));
      });
      historySidebar.querySelectorAll<HTMLButtonElement>(".chat-sidlink").forEach((btn) => {
        btn.addEventListener("click", () => {
          const s = groupSessions(latestMessages)[Number(btn.dataset.idx)];
          if (!s) return;
          window.dispatchEvent(new CustomEvent("phantom-open-session", { detail: s }));
        });
      });
    };
    fillSessions();
    const openSessions = () => {
      fillSessions();
      sessionsOverlay.scrollTop = 0;
      sessionsOverlay.classList.add("open");
    };
    const closeSessions = () => sessionsOverlay.classList.remove("open");
    root.querySelector<HTMLElement>("#gridBtn")?.addEventListener("click", () => sessionsOverlay.classList.toggle("open"));
    root.querySelector<HTMLElement>("#burgerBtn")?.addEventListener("click", () => sessionsOverlay.classList.add("open"));
    sessionsOverlay.addEventListener("click", (e) => {
      if (e.target === sessionsOverlay || (e.target as HTMLElement).closest(".projects-head")) closeSessions();
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSessions();
    };
    addEventListener("keydown", onKey);

    /* ---- Let's Talk = voice chat ---- */
    root.querySelectorAll<HTMLElement>(".talk-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("phantom-voice"));
        location.hash = "#/about";
      });
    });

    /* ---- messages change → refresh overlay + strip ---- */
    const onMessages = (e: Event) => {
      const detail = (e as CustomEvent<Msg[] | undefined>).detail;
      if (detail) latestMessages = detail;
      fillSessions();
    };
    addEventListener("phantom-messages", onMessages);

    /* ---- about tabs ---- */
    const aboutTabs = root.querySelector<HTMLElement>("#aboutTabs");
    const tabInd = aboutTabs?.querySelector<HTMLElement>(".tab-indicator");
    let moveTabInd = () => {};
    if (aboutTabs && tabInd) {
      moveTabInd = () => {
        const a = aboutTabs.querySelector("button.tab.active") as HTMLElement | null;
        if (!a) return;
        tabInd.style.left = `${a.offsetLeft}px`;
        tabInd.style.width = `${a.offsetWidth}px`;
      };
      aboutTabs.querySelectorAll<HTMLButtonElement>("button.tab").forEach((btn) => {
        btn.addEventListener("click", () => {
          aboutTabs.querySelectorAll("button.tab").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          moveTabInd();
          const approach = btn.dataset.tab === "approach";
          const agencyBody = root.querySelector<HTMLElement>("#agencyBody")!;
          const approachPanel = root.querySelector<HTMLElement>("#approachPanel")!;
          agencyBody.hidden = approach;
          approachPanel.hidden = !approach;
        });
      });
    }

    /* ---- boot ---- */
    route();
    const onResizeInd = () => moveIndicator();
    addEventListener("resize", () => {
      moveIndicator();
      moveTabInd();
    });
    moveIndicator();
    moveTabInd();
    const t100 = setTimeout(() => {
      moveIndicator();
      moveTabInd();
    }, 100);

    setChatRoot(root.querySelector<HTMLElement>("#ph-chat-root"));

    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("phantom-messages", onMessages);
      clearInterval(clockTimer);
      clearTimeout(t100);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      {/* The clone's DOM, verbatim */}
      <div ref={rootRef} />
      {/* JARVIS chat, portaled into the About view */}
      {chatRoot && <PhantomChat bootstrap={bootstrap} soundOn={soundOn} portalTarget={chatRoot} />}
    </>
  );
}

"use client";

import Link from "next/link";

type Props = {
  model: string;
  view: "grid" | "chat";
  onView: (v: "grid" | "chat") => void;
  muted: boolean;
  onToggleMute: () => void;
};

export default function TopChrome({ model, view, onView, muted, onToggleMute }: Props) {
  return (
    <header className="ph-chrome">
      <span className="ph-wordmark">
        JARVIS<sup>®</sup>
      </span>

      <p className="ph-tagline">
        JARVIS IS A PERSONAL AI
        <br />
        THAT LISTENS, RESEARCHES
        <br />
        AND ACTS FOR YOU.
      </p>

      <div className="ph-chrome-right">
        <span className="ph-readout">
          <span className="dot" /> {model || "NO MODEL"}
        </span>

        <button className={`ph-sound ${muted ? "off" : ""}`} onClick={onToggleMute} aria-label="Toggle sound">
          <span className="eq" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          SOUND&nbsp;[{muted ? "OFF" : "ON"}]
        </button>

        <nav className="ph-pillnav" role="group" aria-label="Views">
          <button className={view === "grid" ? "active" : ""} onClick={() => onView("grid")}>
            GRID
          </button>
          <button className={view === "chat" ? "active" : ""} onClick={() => onView("chat")}>
            CHAT
          </button>
        </nav>

        <span className="ph-readout">
          <Link href="/data">DATA</Link>
          <span className="dim"> / </span>
          <Link href="/settings">SETTINGS</Link>
          <span className="dim"> / </span>
          <Link href="/">CLASSIC</Link>
        </span>
      </div>
    </header>
  );
}

"use client";

import { useMemo, useRef, useState } from "react";
import { groupSessions, type Msg, type Session } from "./phantomHelpers";

type Props = {
  messages: Msg[];
  onOpen: (session: Session) => void;
  onNew: () => void;
};

function sessionDate(s: Session): string {
  const last = s.messages[s.messages.length - 1];
  const ts = (last as { createdAt?: unknown }).createdAt;
  if (typeof ts === "string" && !isNaN(Date.parse(ts))) {
    return new Date(ts).toISOString().slice(0, 10);
  }
  return "—";
}

export default function HistoryGrid({ messages, onOpen, onNew }: Props) {
  const sessions = useMemo(() => groupSessions(messages), [messages]);
  const [dragging, setDragging] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent) => {
    if (window.innerWidth < 768) return; // mobile uses native scroll
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = { startX: e.clientX, startY: e.clientY, baseX: offset.x, baseY: offset.y };
    setDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    setOffset({ x: d.baseX + (e.clientX - d.startX), y: d.baseY + (e.clientY - d.startY) });
  };
  const onPointerUp = () => {
    dragRef.current = null;
    setDragging(false);
  };

  const tiles: Array<{ key: string; session?: Session }> = [
    { key: "new" },
    ...sessions.map((s, i) => ({ key: String(i), session: s })),
  ];

  return (
    <div
      className={`ph-grid ${dragging ? "dragging" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        className="ph-grid-viewport"
        style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
      >
        {tiles.map((t, i) =>
          t.session ? (
            <button
              key={t.key}
              className="ph-tile"
              onClick={() => {
                if (!dragging) onOpen(t.session as Session);
              }}
            >
              <span className="ph-tile-title">{t.session.title || "UNTITLED"}</span>
              <span className="ph-tile-meta">
                {String(i).padStart(2, "0")} / {sessionDate(t.session)} / {t.session.messages.length} MSG
              </span>
            </button>
          ) : (
            <button
              key={t.key}
              className="ph-tile ph-tile-new"
              onClick={() => {
                onNew();
              }}
            >
              + NEW SESSION
            </button>
          ),
        )}
      </div>
      <span className="ph-grid-hint">DRAG TO EXPLORE — CLICK A TILE TO RESUME</span>
    </div>
  );
}

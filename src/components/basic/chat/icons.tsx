"use client";

/* ---- Icons: Material Symbols Rounded (the exact family the reference renders) ---- */
export type IconProps = { className?: string; filled?: boolean; muted?: boolean };

function Sym(name: string, p: IconProps) {
  const m = p.className?.match(/(?:^|\s)h-(\d+(?:\.\d+)?)/);
  const px = m ? parseFloat(m[1]) * 4 : 24;
  return (
    <span
      aria-hidden
      className={`material-symbols-rounded select-none ${p.className ?? ""}`}
      style={{
        fontSize: `${px}px`,
        fontVariationSettings: `'FILL' ${p.filled ? 1 : 0}, 'wght' 400, 'GRAD' 0, 'opsz' 24`,
      }}
    >
      {name}
    </span>
  );
}

export const Icon = {
  Menu: (p: IconProps) => Sym("menu", p),
  Edit: (p: IconProps) => Sym("edit", p),
  Compose: (p: IconProps) => Sym("edit_square", p),
  Plus: (p: IconProps) => Sym("add", p),
  Camera: (p: IconProps) => Sym("photo_camera", p),
  Mic: (p: IconProps) => Sym("mic", p),
  ArrowUp: (p: IconProps) => Sym("arrow_upward", p),
  Square: (p: IconProps) => Sym("stop", p),
  Close: (p: IconProps) => Sym("close", p),
  Copy: (p: IconProps) => Sym("content_copy", p),
  Check: (p: IconProps) => Sym("check", p),
  ThumbUp: (p: IconProps) => Sym("thumb_up", p),
  ThumbDown: (p: IconProps) => Sym("thumb_down", p),
  Refresh: (p: IconProps) => Sym("refresh", p),
  Volume: (p: IconProps) => Sym(p.muted ? "volume_off" : "volume_up", p),
  Settings: (p: IconProps) => Sym("settings", p),
  Database: (p: IconProps) => Sym("database", p),
  Quiz: (p: IconProps) => Sym("quiz", p),
  Calendar: (p: IconProps) => Sym("calendar_month", p),
  Mail: (p: IconProps) => Sym("mail", p),
  News: (p: IconProps) => Sym("newspaper", p),
  List: (p: IconProps) => Sym("checklist", p),
  Idea: (p: IconProps) => Sym("lightbulb", p),
  Panel: (p: IconProps) => Sym("left_panel_close", p),
  ChevronDown: (p: IconProps) => Sym("arrow_drop_down", p),
  ChevronRight: (p: IconProps) => Sym("chevron_right", p),
  ArrowUpRight: (p: IconProps) => Sym("north_east", p),
  Image: (p: IconProps) => Sym("image", p),
  Chat: (p: IconProps) => Sym("chat_bubble", p),
  Share: (p: IconProps) => Sym("share", p),
  Upload: (p: IconProps) => Sym("add_photo_alternate", p),
  /* Brand spark stays a generic mark — the reference's logo itself is proprietary. */
  Spark: (p: { className?: string }) => (
    <svg className={p.className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2c.6 4.8 4.2 8.4 9 9-4.8.6-8.4 4.2-9 9-.6-4.8-4.2-8.4-9-9 4.8-.6 8.4-4.2 9-9z" />
    </svg>
  ),
};

/** Spark mark — brand and assistant avatar. */
export function LogoTile({ className }: { className?: string }) {
  return <Icon.Spark className={`shrink-0 text-accent ${className ?? "h-6 w-6"}`} />;
}

import { cn } from "@/lib/cn";

/** "SOUND [ON|OFF]" with a 4-bar equalizer — gates spoken replies. */
export function SoundToggle({ on, onToggle, className }: { on: boolean; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={on}
      className={cn(
        "flex items-center gap-2.5 font-os-mono text-xs tracking-[0.04em] whitespace-nowrap text-os-soft hover:text-os-bright sm:text-[13px]",
        className,
      )}
    >
      <span aria-hidden className="inline-grid grid-cols-[repeat(4,3px)] gap-0.5">
        {Array.from({ length: 4 }, (_, i) => (
          <i
            key={i}
            className={cn("h-[3px] rounded-[1px] bg-os-grey-2", on && "motion-safe:animate-os-eq")}
            style={on ? { animationDelay: `${i * 0.15}s` } : undefined}
          />
        ))}
      </span>
      SOUND [{on ? "ON" : "OFF"}]
    </button>
  );
}

import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";

/** "SOUND [ON|OFF]" with a 4-bar equalizer — gates spoken replies. */
export function SoundToggle({ on, onToggle, className }: { on: boolean; onToggle: () => void; className?: string }) {
  return (
    <Button
      variant="toolsText"
      size="none"
      onClick={onToggle}
      aria-pressed={on}
      className={cn(
        // Text-only control was ~20px tall — far under the 40px touch floor.
        "flex min-h-10 items-center gap-2.5 px-1 py-1 text-[12px] tracking-[0.04em] whitespace-nowrap sm:min-h-0 sm:px-0 sm:py-0 sm:text-[13px] leading-[16px] sm:leading-[17.3333px]",
        className,
      )}
    >
      <span aria-hidden className="inline-grid grid-cols-[repeat(4,3px)] gap-0.5">
        {Array.from({ length: 4 }, (_, i) => (
          <i
            key={i}
            className={cn("h-[3px] rounded-[1px] bg-tools-grey-2", on && "motion-safe:animate-tools-eq")}
            style={on ? { animationDelay: `${i * 0.15}s` } : undefined}
          />
        ))}
      </span>
      SOUND [{on ? "ON" : "OFF"}]
    </Button>
  );
}

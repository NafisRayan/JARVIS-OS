import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";

/** "SOUND [ON|OFF]" with a 4-bar equalizer — gates spoken replies. */
export function SoundToggle({ on, onToggle, className }: { on: boolean; onToggle: () => void; className?: string }) {
  const Icon = on ? Volume2 : VolumeX;
  return (
    <Button
      variant="toolsText"
      size="none"
      onClick={onToggle}
      aria-pressed={on}
      className={cn(
        // Text-only control was ~20px tall — far under the 40px touch floor.
        "flex min-h-10 min-w-10 shrink-0 items-center justify-center gap-2.5 px-1 py-1 text-[13px] whitespace-nowrap sm:min-h-0 sm:min-w-0 sm:px-0 sm:py-0 leading-[16px] sm:leading-[17.3333px]",
        className,
      )}
    >
      {/* Phones show only a speaker icon, so "Let's Talk" fits on screen. */}
      <Icon aria-hidden className={cn("size-5 sm:hidden", on && "text-tools-bright")} />
      <span aria-hidden className="hidden grid-cols-[repeat(4,3px)] gap-0.5 sm:inline-grid">
        {Array.from({ length: 4 }, (_, i) => (
          <i
            key={i}
            className={cn("h-[3px] rounded-[1px] bg-tools-grey", on && "motion-safe:animate-tools-eq")}
            style={on ? { animationDelay: `${i * 0.15}s` } : undefined}
          />
        ))}
      </span>
      <span className="max-sm:sr-only">SOUND [{on ? "ON" : "OFF"}]</span>
    </Button>
  );
}

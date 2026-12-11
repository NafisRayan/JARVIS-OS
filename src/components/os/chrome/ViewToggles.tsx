import { LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/cn";

type Props = {
  visible: boolean;
  listOpen: boolean;
  onShowGrid: () => void;
  onShowList: () => void;
};

/** Bottom-left grid ↔ list switch for the Tools view. Sits above the list
 * overlay so it can toggle back. */
export function ViewToggles({ visible, listOpen, onShowGrid, onShowList }: Props) {
  const btn = "relative z-10 flex size-11 items-center justify-center rounded-full transition-colors duration-300 sm:size-[54px]";
  return (
    <div
      role="group"
      aria-label="Tools layout"
      inert={!visible}
      className={cn(
        "fixed bottom-[calc(84px+env(safe-area-inset-bottom))] left-3 z-60 flex items-center rounded-full bg-os-chrome p-0.5 backdrop-blur-md",
        "transition-opacity duration-450 ease-os sm:bottom-[calc(38px+env(safe-area-inset-bottom))] sm:left-[18px] sm:p-[3px]",
        visible ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute top-0.5 left-0.5 size-11 rounded-full bg-os-bright transition-transform duration-350 ease-os sm:top-[3px] sm:left-[3px] sm:size-[54px]",
          listOpen && "translate-x-full",
        )}
      />
      <button
        type="button"
        onClick={onShowGrid}
        aria-pressed={!listOpen}
        aria-label="Grid view"
        className={cn(btn, listOpen ? "text-os-grey" : "text-os-ink")}
      >
        <LayoutGrid className="size-4 sm:size-5" />
      </button>
      <button
        type="button"
        onClick={onShowList}
        aria-pressed={listOpen}
        aria-label="List view"
        className={cn(btn, listOpen ? "text-os-ink" : "text-os-grey hover:text-os-bright")}
      >
        <List className="size-4 sm:size-5" />
      </button>
    </div>
  );
}

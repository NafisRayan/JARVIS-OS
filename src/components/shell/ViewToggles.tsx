import { LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";

type Props = {
  visible: boolean;
  listOpen: boolean;
  onShowGrid: () => void;
  onShowList: () => void;
};

/** Bottom-left grid ↔ list switch for the Tools view. Sits above the list
 * overlay so it can toggle back. */
export function ViewToggles({ visible, listOpen, onShowGrid, onShowList }: Props) {
  return (
    <div
      role="group"
      aria-label="Tools layout"
      inert={!visible}
      className={cn(
        "fixed bottom-[calc(84px+env(safe-area-inset-bottom))] left-3 z-60 flex items-center rounded-full bg-background p-0.5 shadow-float",
        "transition-opacity duration-450 ease-tools sm:bottom-[calc(38px+env(safe-area-inset-bottom))] sm:left-[18px] sm:p-[3px]",
        visible ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute top-0.5 left-0.5 size-11 rounded-full bg-secondary transition-transform duration-350 ease-tools sm:top-[3px] sm:left-[3px] sm:size-[54px]",
          listOpen && "translate-x-full",
        )}
      />
      <Button
        variant="toolsToggle"
        size="none"
        onClick={onShowGrid}
        aria-pressed={!listOpen}
        aria-label="Grid view"
        className={listOpen ? "text-muted-foreground hover:text-foreground" : "text-foreground"}
      >
        <LayoutGrid className="size-4 sm:size-5" />
      </Button>
      <Button
        variant="toolsToggle"
        size="none"
        onClick={onShowList}
        aria-pressed={listOpen}
        aria-label="List view"
        className={listOpen ? "text-foreground" : "text-muted-foreground hover:text-foreground"}
      >
        <List className="size-4 sm:size-5" />
      </Button>
    </div>
  );
}

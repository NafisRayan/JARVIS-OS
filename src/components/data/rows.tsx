import type { ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { ListRow, Tip } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";

/** Icon button that deletes one item. `label` quotes the item for screen
 * readers, so the tooltip shows the short `tip` instead. */
export function DeleteButton({
  label,
  tip = "Delete",
  icon = <Trash2 aria-hidden />,
  disabled,
  onClick,
}: {
  label: string;
  tip?: string;
  icon?: ReactNode;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Tip label={tip}>
      <Button variant="ghost" size="icon" aria-label={label} disabled={disabled} onClick={onClick}>
        {icon}
      </Button>
    </Tip>
  );
}

/** List item of a data section: content left, trailing action right. */
export function DataRow({ action, children }: { action?: ReactNode; children: ReactNode }) {
  return (
    <ListRow>
      <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
      {action}
    </ListRow>
  );
}

/** Small secondary line under an item (dates, sources). */
export function Meta({ children }: { children: ReactNode }) {
  return <p className="text-xs break-words text-muted-foreground">{children}</p>;
}

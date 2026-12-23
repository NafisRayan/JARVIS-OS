import type { ReactNode } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/cn";

/** One chat message in a studio transcript. */
export function StudioMessage({ role, children }: { role: "user" | "assistant" | "system"; children: ReactNode }) {
  return (
    <div
      className={cn(
        "max-w-[90%] rounded-lg px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap",
        role === "user" ? "self-end bg-primary text-primary-foreground" : "self-start bg-muted",
      )}
    >
      {children}
    </div>
  );
}

/** Card that pauses the agent until the user acts. */
export function DecisionCard({
  icon,
  title,
  description,
  children,
  actions,
}: {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2} className="flex min-w-0 items-center gap-2 break-words [&_svg]:size-4 [&_svg]:shrink-0">
          {icon}
          <span className="min-w-0">{title}</span>
        </CardTitle>
        {description && <CardDescription className="break-words">{description}</CardDescription>}
      </CardHeader>
      {children && <CardContent>{children}</CardContent>}
      <CardFooter className="flex-wrap gap-2">{actions}</CardFooter>
    </Card>
  );
}

/** The approve / deny pair, with approve as the one primary action. */
export function ApprovalActions({ disabled, onDecide }: { disabled: boolean; onDecide: (approved: boolean) => void }) {
  return (
    <>
      <Button disabled={disabled} onClick={() => onDecide(true)}>
        <Check aria-hidden /> Approve
      </Button>
      <Button variant="outline" disabled={disabled} onClick={() => onDecide(false)}>
        <X aria-hidden /> Deny
      </Button>
    </>
  );
}

import Link from "next/link";
import { CenteredCard, CenteredPage } from "@/components/CenteredCard";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <CenteredPage>
      <CenteredCard title="Page not found" description="404: the route you requested does not exist in this JARVIS instance.">
        <Button asChild className="w-full">
          <Link href="/os">Return to JARVIS</Link>
        </Button>
      </CenteredCard>
    </CenteredPage>
  );
}

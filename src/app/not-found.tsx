import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-neutral-950 px-6 text-center text-neutral-100">
      <p className="font-mono text-xs uppercase tracking-widest text-neutral-500">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-2 max-w-sm text-sm text-neutral-400">
        The route you requested does not exist in this JARVIS instance.
      </p>
      <Button
        asChild
        variant="bare"
        size="none"
        className="mt-6 rounded-full bg-white px-5 py-2 text-sm font-medium text-neutral-950 transition hover:bg-neutral-200"
      >
        <Link href="/os">Return to JARVIS</Link>
      </Button>
    </main>
  );
}

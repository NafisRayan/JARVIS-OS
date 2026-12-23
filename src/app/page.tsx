import type { Metadata } from "next";
import { connection } from "next/server";
import { AppShell } from "@/components/shell/AppShell";
import { loadChatBootstrap } from "@/lib/bootstrap";

export const metadata: Metadata = { title: "OS" };

// Blocking dynamic route: transcript + settings are read from the DB at
// request time and rendered into the first HTML (no client fetch waterfall).
export const instant = false;

export default async function HomePage() {
  await connection();
  return <AppShell bootstrap={await loadChatBootstrap()} />;
}

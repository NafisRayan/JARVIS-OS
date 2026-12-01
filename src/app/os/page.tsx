import type { Metadata } from "next";
import { connection } from "next/server";
import { OsApp } from "@/components/os/OsApp";
import { loadChatBootstrap } from "@/lib/bootstrap";

export const metadata: Metadata = { title: "OS" };

// Blocking dynamic route: transcript + settings are read from the DB at
// request time and rendered into the first HTML (no client fetch waterfall).
export const instant = false;

export default async function OsPage() {
  await connection();
  return <OsApp bootstrap={await loadChatBootstrap()} />;
}

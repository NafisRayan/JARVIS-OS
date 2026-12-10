import { connection } from "next/server";
import ChatClient from "@/components/basic/ChatClient";
import { loadChatBootstrap } from "@/lib/bootstrap";

// Blocking dynamic route: transcript + settings are read from the DB at
// request time and rendered into the first HTML (no client fetch waterfall).
export const instant = false;

export default async function BasicPage() {
  await connection();
  return <ChatClient bootstrap={await loadChatBootstrap()} />;
}

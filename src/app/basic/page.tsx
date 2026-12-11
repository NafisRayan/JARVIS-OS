import { connection } from "next/server";
import ChatView from "@/components/basic/chat/ChatView";
import { loadChatBootstrap } from "@/lib/bootstrap";

// Blocking dynamic route: transcript + settings are read from the DB at
// request time and rendered into the first HTML (no client fetch waterfall).
export const instant = false;

export default async function BasicPage() {
  await connection();
  return <ChatView bootstrap={await loadChatBootstrap()} />;
}

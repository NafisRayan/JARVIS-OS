import { connection } from "next/server";
import { getSettings } from "@/lib/settings";
import { loadChat } from "@/lib/chatStore";
import PhantomClient from "@/components/phantom/PhantomClient";
import type { UIMessage } from "ai";

// Request-time data (history + settings) read directly from the DB — same
// pattern as the default UI's page (cacheComponents requires connection()).
export const instant = false;

export default async function PhantomPage() {
  await connection();

  // Dead/corrupted local storage must not 500 — degrade to empty transcript
  // with a visible banner (same behavior as the default UI).
  let messages: UIMessage[] = [];
  let storageError = false;
  try {
    messages = await loadChat();
  } catch {
    storageError = true;
  }
  const settings = await getSettings();

  return (
    <PhantomClient
      bootstrap={{
        messages,
        model: settings.model,
        visionCapable: settings.visionCapable,
        cloudStt: Boolean(settings.sttApiKey),
        storageError,
      }}
    />
  );
}

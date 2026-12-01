"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Settings now lives inside the single-page phantom app as a view —
// deep links to /phantom/settings redirect to /phantom#/settings.
export default function PhantomSettingsRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/phantom#/settings");
  }, [router]);
  return (
    <div style={{ position: "fixed", inset: 0, background: "#030303", color: "#fff", fontFamily: "'IBM Plex Mono', monospace", fontSize: 13, letterSpacing: "0.08em", display: "flex", alignItems: "center", justifyContent: "center" }}>
      OPENING SETTINGS…
    </div>
  );
}

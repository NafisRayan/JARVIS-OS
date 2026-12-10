import type { ReactNode } from "react";
import type { Metadata } from "next";
import "./phantom.css";

export const metadata: Metadata = { title: "JARVIS // PHANTOM" };

export default function PhantomLayout({ children }: { children: ReactNode }) {
  return (
    <div className="ph-root">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link
        href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&display=swap"
        rel="stylesheet"
      />
      {children}
    </div>
  );
}

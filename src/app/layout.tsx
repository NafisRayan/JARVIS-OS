import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import RegisterSW from "@/components/RegisterSW";
import { AppPrefs } from "@/components/chat/parity/AppPrefs";
import { PREFS_BOOT_SCRIPT } from "@/components/chat/parity/prefs-boot";
import { jakarta, plexMono } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "JARVIS", template: "%s · JARVIS" },
  description: "Personal voice assistant",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#070709",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${jakarta.variable} ${plexMono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFS_BOOT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        {children}
        <RegisterSW />
        <Suspense fallback={null}>
          <AppPrefs />
        </Suspense>
      </body>
    </html>
  );
}

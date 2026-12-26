import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import RegisterSW from "@/components/RegisterSW";
import { AppPrefs } from "@/components/chat/parity/AppPrefs";
import { PREFS_BOOT_SCRIPT } from "@/components/chat/parity/prefs-boot";
import { ConfirmProvider } from "@/components/shared/confirm";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { inter, mona, plexMono } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "JARVIS OS", template: "%s · JARVIS OS" },
  description: "Self-hosted Personal AI OS & Autonomous Coding Agent",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#090909",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${mona.variable} ${plexMono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFS_BOOT_SCRIPT }} />
      </head>
      <body suppressHydrationWarning className="flex min-h-full flex-col">
        <TooltipProvider>
          <ConfirmProvider>{children}</ConfirmProvider>
        </TooltipProvider>
        <Toaster />
        <RegisterSW />
        <Suspense fallback={null}>
          <AppPrefs />
        </Suspense>
      </body>
    </html>
  );
}

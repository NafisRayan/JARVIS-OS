import type { Metadata } from "next";
import BrowserStudio from "@/components/browser/BrowserStudio";

export const metadata: Metadata = {
  title: "Agent Browser",
  description: "Autonomous Playwright/CDP web browsing agent with live viewport and approval controls",
};

export default function BasicBrowserPage() {
  return <BrowserStudio theme="basic" active backHref="/basic" />;
}

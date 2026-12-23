import type { Metadata } from "next";

export const metadata: Metadata = { title: "Basic" };

export default function BasicLayout({ children }: LayoutProps<"/basic">) {
  return children;
}

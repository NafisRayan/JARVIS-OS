import type { Metadata } from "next";
import CodingStudio from "@/components/code/CodingStudio";

export const metadata: Metadata = {
  title: "Code Studio",
  description: "Autonomous Pi coding agent with isolated Vercel Sandbox workspaces",
};

export default function BasicCodePage() {
  return <CodingStudio theme="basic" active backHref="/basic" />;
}

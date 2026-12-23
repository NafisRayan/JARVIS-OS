// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TodosSection } from "@/components/data/TodosSection";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

describe("undo after leaving a section", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the restored item in the section that is mounted now", async () => {
    let todos = [{ id: 1, text: "Buy milk", done: false, createdAt: "2026-01-01T00:00:00Z", completedAt: null }];
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") todos = [];
      if (init?.method === "POST") todos = [{ id: 2, text: JSON.parse(String(init.body)).text, done: false, createdAt: "2026-01-01T00:00:00Z", completedAt: null }];
      return { ok: true, json: async () => (init?.method === "POST" ? { id: 2, todo: todos[0] } : { todos }) } as Response;
    }));
    const user = userEvent.setup();
    const ui = (key: string) => <TooltipProvider><TodosSection key={key} active /><Toaster /></TooltipProvider>;
    const { rerender } = render(ui("first"));
    await screen.findByText("Buy milk");
    await user.click(screen.getByRole("button", { name: /delete/i }));
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(screen.queryByText("Buy milk")).toBeNull();

    rerender(ui("second")); // leave and come back
    await screen.findByText(/no to-dos yet/i);
    await user.click(undo);
    expect(await screen.findByText("Buy milk")).toBeInTheDocument();
  });
});

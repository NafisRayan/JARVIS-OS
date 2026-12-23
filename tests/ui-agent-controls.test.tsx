// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChatSidebar } from "@/components/basic/chat/ChatSidebar";
import { GuideButton } from "@/components/chat/parity/Onboarding";
import { CodingControls } from "@/components/code/CodingControls";
import { TooltipProvider } from "@/components/ui/tooltip";

vi.mock("next/navigation", () => ({ usePathname: () => "/os", useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));

function controls() {
  const props = { onRuntimeMode: vi.fn(), onApprovalMode: vi.fn(), onThinkingLevel: vi.fn(), onSnapshot: vi.fn() };
  render(
    <TooltipProvider delayDuration={0}>
      <CodingControls hasWorkspace streaming={false} runtimeMode="sandbox" approvalMode="safe" thinkingLevel="medium" {...props} />
    </TooltipProvider>,
  );
  return props;
}

describe("coding agent controls", () => {
  it("arrow keys only move focus; Enter switches the runtime", async () => {
    const user = userEvent.setup();
    const { onRuntimeMode } = controls();
    await user.tab();
    expect(screen.getByRole("tab", { name: "Sandbox" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Host" })).toHaveFocus();
    expect(onRuntimeMode).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    expect(onRuntimeMode).toHaveBeenCalledExactlyOnceWith("host");
  });

  it("typing a letter on the closed approval select changes nothing", async () => {
    const user = userEvent.setup();
    const { onApprovalMode } = controls();
    act(() => screen.getByRole("combobox", { name: "Approval mode" }).focus());
    await user.keyboard("a");
    expect(onApprovalMode).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("option", { name: "Auto" }));
    expect(onApprovalMode).toHaveBeenCalledExactlyOnceWith("auto");
  });

  it("explains the runtime when reached by keyboard", async () => {
    const user = userEvent.setup();
    controls();
    await user.tab();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/isolated Vercel Sandbox/);
  });
});

describe("overlays do not outlive their page", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("closes the guide when the view changes underneath it", async () => {
    const user = userEvent.setup();
    render(<TooltipProvider><GuideButton /></TooltipProvider>);
    await user.click(screen.getByRole("button"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    act(() => void dispatchEvent(new HashChangeEvent("hashchange")));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes the history drawer once the sidebar docks", () => {
    let grow = () => {};
    const media = { matches: false, addEventListener: (_: string, fn: () => void) => (grow = fn), removeEventListener: vi.fn() };
    vi.stubGlobal("matchMedia", () => media);
    const onClose = vi.fn();
    const props = { sidebarOpen: true, railCollapsed: false, onToggleRail: vi.fn(), onClose, sessions: [], activeSessionId: null, onNewChat: vi.fn(), onOpenSession: vi.fn() };
    render(<TooltipProvider><ChatSidebar {...(props as unknown as Parameters<typeof ChatSidebar>[0])} /></TooltipProvider>);
    grow();
    expect(onClose).not.toHaveBeenCalled();
    media.matches = true;
    grow();
    expect(onClose).toHaveBeenCalledOnce();
  });
});

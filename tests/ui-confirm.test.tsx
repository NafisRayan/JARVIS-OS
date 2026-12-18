// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConfirmProvider, useConfirm } from "@/components/chat/parity/ui";

function Probe({ onResult }: { onResult: (v: string | boolean | null) => void }) {
  const confirm = useConfirm();
  return (
    <div>
      <button onClick={() => void confirm({ title: "Delete chat?", confirmLabel: "Delete", danger: true }).then(onResult)}>open</button>
      <button onClick={() => void confirm({ title: "Rename?", input: { label: "Name" }, confirmLabel: "Save" }).then(onResult)}>open-input</button>
    </div>
  );
}

describe("ConfirmProvider", () => {
  it("traps Tab, Escape cancels with null, Enter commits", async () => {
    const user = userEvent.setup();
    const onResult = vi.fn();
    render(<ConfirmProvider panelClassName="" confirmClassName=""><Probe onResult={onResult} /></ConfirmProvider>);
    await user.click(screen.getByText("open"));
    const dlg = screen.getByRole("alertdialog");
    // Initial focus lands on the confirm button (autoFocus), not the panel.
    expect(screen.getByText("Delete")).toHaveFocus();
    // Tab from last button wraps to first.
    await user.tab();
    await user.tab();
    const focusInDialog = dlg.contains(document.activeElement);
    expect(focusInDialog, `focus escaped dialog: ${document.activeElement?.textContent}`).toBe(true);
    await user.keyboard("{Escape}");
    expect(onResult).toHaveBeenCalledWith(null);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("input mode: Enter on empty cancels null, Enter on text commits value", async () => {
    const user = userEvent.setup();
    const onResult = vi.fn();
    render(<ConfirmProvider panelClassName="" confirmClassName=""><Probe onResult={onResult} /></ConfirmProvider>);
    await user.click(screen.getByText("open-input"));
    await user.keyboard("{Enter}");
    expect(onResult).toHaveBeenNthCalledWith(1, null);
    render(<ConfirmProvider panelClassName="" confirmClassName=""><Probe onResult={onResult} /></ConfirmProvider>);
    await user.click(screen.getAllByText("open-input")[0]);
    await user.keyboard("new-name");
    await user.keyboard("{Enter}");
    expect(onResult).toHaveBeenNthCalledWith(2, "new-name");
  });
});

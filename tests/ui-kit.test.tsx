// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CheckField, Field, IconButton, ListBody, SegmentedTabs, SwitchField } from "@/components/shared/kit";
import { FilePick } from "@/components/shared/file-pick";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TooltipProvider } from "@/components/ui/tooltip";

describe("shared kit", () => {
  it("associates labels with their controls", async () => {
    const user = userEvent.setup();
    const onCheck = vi.fn();
    const onSwitch = vi.fn();
    render(
      <>
        <Field label="Name">{(id) => <Input id={id} />}</Field>
        <CheckField label="Remember" checked={false} onCheckedChange={onCheck} />
        <SwitchField label="Push" checked onCheckedChange={onSwitch} />
      </>,
    );
    expect(screen.getByLabelText("Name").tagName).toBe("INPUT");
    await user.click(screen.getByText("Remember"));
    expect(onCheck).toHaveBeenCalledWith(true);
    await user.click(screen.getByRole("switch", { name: "Push" }));
    expect(onSwitch).toHaveBeenCalledWith(false);
  });

  it("switches tabs by click and arrow key", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const items = [{ id: "a", label: "A" }, { id: "b", label: "B" }] as const;
    render(<SegmentedTabs items={items} active="a" onSelect={onSelect} aria-label="Panels" />);
    await user.click(screen.getByRole("tab", { name: "B" }));
    expect(onSelect).toHaveBeenCalledWith("b");
    onSelect.mockClear();
    screen.getByRole("tab", { name: "A" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(onSelect).toHaveBeenCalledWith("b");
  });

  it("names icon buttons and shows the name on focus", async () => {
    const user = userEvent.setup();
    render(<TooltipProvider delayDuration={0}><IconButton label="Delete note">x</IconButton></TooltipProvider>);
    await user.tab();
    expect(screen.getByRole("button", { name: "Delete note" })).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Delete note");
  });

  it("does not submit a form unless asked to", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(<form onSubmit={onSubmit}><Button>Plain</Button><Button type="submit">Send</Button></form>);
    await user.click(screen.getByRole("button", { name: "Plain" }));
    expect(onSubmit).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("offers a retry when a list fails to load", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    render(<ListBody state={{ status: "error" }} loading={false} retry={retry} noun="notes" empty="None">{() => null}</ListBody>);
    expect(screen.getByRole("alert")).toHaveTextContent("Failed to load notes");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("hands picked files to the caller", async () => {
    const user = userEvent.setup();
    const onFiles = vi.fn();
    const { container } = render(<FilePick onFiles={onFiles}>Upload</FilePick>);
    const file = new File(["x"], "a.txt", { type: "text/plain" });
    await user.upload(container.querySelector("input")!, file);
    expect(onFiles).toHaveBeenCalledWith([file]);
  });
});

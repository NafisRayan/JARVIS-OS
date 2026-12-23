// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SelectMenu, Option } from "@/components/shared/select-menu";

function Harness({ onChange }: { onChange: (v: string) => void }) {
  return (
    <SelectMenu aria-label="Voice" value="alloy" onChange={onChange} className="w-40">
      <Option value="">Pick…</Option>
      <Option value="alloy">Alloy</Option>
      <Option value="nova">Nova</Option>
    </SelectMenu>
  );
}

// SelectMenu is built on shadcn/ui's Radix Select: the trigger is a
// `combobox`, the popover a `listbox` whose focused option is the highlight.
describe("SelectMenu keyboard contract", () => {
  it("arrow keys move the highlight and Enter commits the selection", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    const trigger = screen.getByRole("combobox", { name: "Voice" });
    await user.click(trigger);

    expect(screen.getByRole("listbox")).toBeInTheDocument();
    // Highlight starts on the selected value.
    expect(screen.getByRole("option", { name: "Alloy" })).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("option", { name: "Nova" })).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(screen.getByRole("option", { name: "Alloy" })).toHaveFocus();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onChange).toHaveBeenCalledWith("nova");
    expect(screen.queryByRole("listbox")).toBeNull();
    // Focus returns to the trigger.
    expect(trigger).toHaveFocus();
  });

  it("Home/End jump to the bounds and Escape cancels without committing", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await user.click(screen.getByRole("combobox", { name: "Voice" }));
    await user.keyboard("{End}");
    expect(screen.getByRole("option", { name: "Nova" })).toHaveFocus();
    await user.keyboard("{Home}");
    expect(screen.getByRole("option", { name: "Pick…" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Voice" })).toHaveFocus();
  });

  it("keeps native-select semantics: trigger label reflects the value", async () => {
    const user = userEvent.setup();
    render(<Harness onChange={vi.fn()} />);
    const trigger = screen.getByRole("combobox", { name: "Voice" });
    expect(trigger.textContent).toContain("Alloy");
    await user.click(trigger);
    // Options are rendered as listbox options, not hidden native options.
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Pick…", "Alloy", "Nova"]);
  });

  it("lists mapped options that follow a fixed one", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <SelectMenu aria-label="Project" value="" onChange={onChange}>
        <Option value="">No project</Option>
        {["One", "Two"].map((p) => (
          <Option key={p} value={p}>{p}</Option>
        ))}
      </SelectMenu>,
    );
    await user.click(screen.getByRole("combobox", { name: "Project" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["No project", "One", "Two"]);
    await user.click(screen.getByRole("option", { name: "Two" }));
    expect(onChange).toHaveBeenCalledWith("Two");
  });
});

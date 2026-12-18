// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SelectMenu, Option } from "@/components/chat/parity/ui";

function Harness({ onChange }: { onChange: (v: string) => void }) {
  return (
    <SelectMenu aria-label="Voice" value="alloy" onChange={onChange} className="w-40">
      <Option value="">Pick…</Option>
      <Option value="alloy">Alloy</Option>
      <Option value="nova">Nova</Option>
    </SelectMenu>
  );
}

describe("SelectMenu keyboard contract", () => {
  it("arrow keys move the highlight and Enter commits the selection", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    const trigger = screen.getByRole("button", { name: "Voice" });
    await user.click(trigger);

    // Focus moved into the portal listbox, not left on the trigger.
    const listbox = screen.getByRole("listbox", { name: "Voice" });
    expect(listbox).toHaveFocus();

    // Highlight starts on the selected value.
    const active = () => {
      const id = listbox.getAttribute("aria-activedescendant") ?? "";
      return listbox.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    };
    expect(active()?.textContent).toBe("Alloy");

    // Highlight starts on the selected value (index 1), so one ArrowDown
    // lands on Nova (index 2); a further down wraps to the top.
    await user.keyboard("{ArrowDown}");
    expect(active()?.textContent).toBe("Nova");
    await user.keyboard("{ArrowDown}");
    expect(active()?.textContent).toBe("Pick…");
    await user.keyboard("{ArrowUp}");
    expect(active()?.textContent).toBe("Nova");
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith("nova");
    expect(screen.queryByRole("listbox")).toBeNull();
    // Focus returns to the trigger.
    expect(trigger).toHaveFocus();
  });

  it("Home/End jump to the bounds and Escape cancels without committing", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "Voice" }));
    const listbox = screen.getByRole("listbox", { name: "Voice" });
    const active = () => {
      const id = listbox.getAttribute("aria-activedescendant") ?? "";
      return listbox.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    };

    await user.keyboard("{End}");
    expect(active()?.textContent).toBe("Nova");
    await user.keyboard("{Home}");
    expect(active()?.textContent).toBe("Pick…");
    // Wrap-around at both bounds.
    await user.keyboard("{ArrowUp}");
    expect(active()?.textContent).toBe("Nova");

    await user.keyboard("{Escape}");
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Voice" })).toHaveFocus();
  });

  it("keeps native-select semantics: trigger label reflects the value", async () => {
    const user = userEvent.setup();
    render(<Harness onChange={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: /Voice/ });
    expect(trigger.textContent).toContain("Alloy");
    await user.click(trigger);
    // Options are rendered as listbox options, not hidden native options.
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Pick…", "Alloy", "Nova"]);
  });
});

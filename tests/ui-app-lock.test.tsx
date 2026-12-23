// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppPrefs } from "@/components/chat/parity/AppPrefs";

vi.mock("next/navigation", () => ({ usePathname: () => "/os" }));

const json = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;

describe("idle app lock", () => {
  let unlockOk = false;
  const fetchMock = vi.fn(async (url: string) => {
    if (url === "/api/settings") return json({ idleLockMinutes: 1 });
    if (url === "/api/auth") return json(unlockOk ? {} : { error: "Wrong passphrase" }, unlockOk);
    return json({});
  });

  beforeEach(() => {
    unlockOk = false;
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("ends the session, resists dismissal, and opens only for the right passphrase", async () => {
    render(<><button>app content</button><AppPrefs /></>);
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(61_000));
    const lock = screen.getByRole("dialog");
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", expect.objectContaining({ method: "POST" }));
    // The app behind is out of reach and focus sits in the lock.
    expect(screen.queryByRole("button", { name: "app content" })).toBeNull();
    const pass = screen.getByLabelText("Passphrase");
    expect(pass).toHaveFocus();

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    fireEvent.pointerDown(document.body);
    expect(lock).toBeInTheDocument();

    fireEvent.change(pass, { target: { value: "nope" } });
    fireEvent.submit(pass.closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong passphrase");
    expect(lock).toBeInTheDocument();

    unlockOk = true;
    fireEvent.submit(pass.closest("form")!);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Composer } from "./Composer";

function setup(extra: Partial<Parameters<typeof Composer>[0]> = {}) {
  const onSend = vi.fn();
  const onChange = vi.fn();
  const props = { value: "hello", onChange, onSend, onStop: vi.fn(), onAttach: vi.fn(), onMic: vi.fn(), busy: false, disabled: false, ...extra };
  render(<Composer {...props} />);
  return props;
}

describe("Composer", () => {
  it("Enter sends", () => {
    const p = setup();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Ask Nyx" }), { key: "Enter" });
    expect(p.onSend).toHaveBeenCalledWith("hello");
  });

  it("Shift+Enter adds a line instead", () => {
    const p = setup();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Ask Nyx" }), { key: "Enter", shiftKey: true });
    expect(p.onSend).not.toHaveBeenCalled();
  });

  it("an empty draft cannot be sent", () => {
    const p = setup({ value: "   " });
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Ask Nyx" }), { key: "Enter" });
    expect(p.onSend).not.toHaveBeenCalled();
  });

  it("shows Stop instead of Send while busy", () => {
    const p = setup({ busy: true });
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(p.onStop).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  });

  it("disabled turns off the textbox", () => {
    setup({ disabled: true });
    expect(screen.getByRole("textbox", { name: "Ask Nyx" })).toBeDisabled();
  });

  it("a source chip removes the attachment", () => {
    const onDetach = vi.fn();
    setup({ attached: 3, onDetach });
    fireEvent.click(screen.getByRole("button", { name: "Remove source (3 passages) ×" }));
    expect(onDetach).toHaveBeenCalled();
  });
});

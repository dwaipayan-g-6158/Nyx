import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FindBar } from "./FindBar";

function bar(over: Partial<Parameters<typeof FindBar>[0]> = {}) {
  const props = { query: "", onQuery: vi.fn(), index: 0, count: 0, onNext: vi.fn(), onPrev: vi.fn(), onClose: vi.fn(), focusKey: 0, ...over };
  const view = render(<FindBar {...props} />);
  return { ...props, ...view };
}
const box = () => screen.getByRole("textbox", { name: "Find in this chat" });

describe("FindBar", () => {
  it("is a search region whose box has focus when it opens", () => {
    bar();
    expect(screen.getByRole("search")).toBeInTheDocument();
    expect(box()).toHaveFocus();
  });

  it("typing reports the query; Enter steps forward and Shift+Enter backward", () => {
    const { onQuery, onNext, onPrev } = bar({ query: "tea", count: 3 });
    fireEvent.change(box(), { target: { value: "tea!" } });
    expect(onQuery).toHaveBeenCalledWith("tea!");
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(onNext).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(box(), { key: "Enter", shiftKey: true });
    expect(onPrev).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Next match" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous match" }));
    expect(onNext).toHaveBeenCalledTimes(2);
    expect(onPrev).toHaveBeenCalledTimes(2);
  });

  it("Escape closes and keeps the window from closing too", () => {
    const { onClose } = bar({ query: "tea", count: 1 });
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    box().dispatchEvent(event);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Close find" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("says where it is, says when nothing matches, and says nothing before a query", () => {
    const { rerender, ...props } = bar({ query: "tea", index: 1, count: 4 });
    expect(screen.getByRole("status")).toHaveTextContent("2 of 4");
    rerender(<FindBar {...props} query="zzz" index={0} count={0} />);
    expect(screen.getByRole("status")).toHaveTextContent("No results");
    expect(screen.getByRole("button", { name: "Next match" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Previous match" })).toBeDisabled();
    rerender(<FindBar {...props} query="" index={0} count={0} />);
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("Ctrl+F again selects the text in the box (focusKey changes)", () => {
    const { rerender, ...props } = bar({ query: "tea", count: 1 });
    (document.activeElement as HTMLElement).blur();
    expect(box()).not.toHaveFocus();
    rerender(<FindBar {...props} focusKey={1} />);
    expect(box()).toHaveFocus();
    expect((box() as HTMLInputElement).selectionStart).toBe(0);
    expect((box() as HTMLInputElement).selectionEnd).toBe(3);
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

  describe("snip", () => {
    const THUMB = "data:image/png;base64,AAAA";
    const names = () => screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));

    it("the snip button sits right after Attach and only renders when onSnip is given", () => {
      const onSnip = vi.fn();
      setup({ onSnip });
      expect(names().slice(0, 3)).toEqual(["Attach a file", "Snip a screen area", "Voice"]);
      fireEvent.click(screen.getByRole("button", { name: "Snip a screen area" }));
      expect(onSnip).toHaveBeenCalledTimes(1);
    });

    it("there is no snip button without onSnip", () => {
      setup();
      expect(screen.queryByRole("button", { name: "Snip a screen area" })).toBeNull();
      expect(names().slice(0, 2)).toEqual(["Attach a file", "Voice"]);
    });

    it("it is disabled while busy or disabled", () => {
      const onSnip = vi.fn();
      const { unmount } = render(<Composer value="" onChange={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onAttach={vi.fn()} onMic={vi.fn()} busy disabled={false} onSnip={onSnip} />);
      expect(screen.getByRole("button", { name: "Snip a screen area" })).toBeDisabled();
      unmount();
      render(<Composer value="" onChange={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onAttach={vi.fn()} onMic={vi.fn()} busy={false} disabled onSnip={onSnip} />);
      expect(screen.getByRole("button", { name: "Snip a screen area" })).toBeDisabled();
    });

    it("it is also disabled while a snip is running", () => {
      const onSnip = vi.fn();
      setup({ onSnip, snipping: true });
      const button = screen.getByRole("button", { name: "Snip a screen area" });
      expect(button).toBeDisabled();
      fireEvent.click(button);
      expect(onSnip).not.toHaveBeenCalled();
    });

    it("a snip chip shows the thumbnail, the label and a remove button that calls onDetach", () => {
      const onDetach = vi.fn();
      const { container } = render(<Composer value="" onChange={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onAttach={vi.fn()} onMic={vi.fn()} busy={false} disabled={false} snipThumb={THUMB} onDetach={onDetach} />);
      expect(container.querySelector("img")).toHaveAttribute("src", THUMB);
      expect(screen.getByText("Screenshot · sent to Claude if connected")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Remove screenshot ×" }));
      expect(onDetach).toHaveBeenCalledTimes(1);
    });

    it("in an Incognito chat the snip chip says the screenshot stays on this PC", () => {
      const { container } = render(<Composer value="" onChange={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onAttach={vi.fn()} onMic={vi.fn()} busy={false} disabled={false} snipThumb={THUMB} snipLocal onDetach={vi.fn()} />);
      expect(container.querySelector("img")).toHaveAttribute("src", THUMB);
      expect(screen.getByText("Screenshot · read as text on this PC")).toBeInTheDocument();
      expect(screen.queryByText("Screenshot · sent to Claude if connected")).toBeNull();
    });

    it("the snip chip wins over the file chip", () => {
      const { container } = render(<Composer value="" onChange={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onAttach={vi.fn()} onMic={vi.fn()} busy={false} disabled={false} attached={3} snipThumb={THUMB} onDetach={vi.fn()} />);
      expect(screen.getByText("Screenshot · sent to Claude if connected")).toBeInTheDocument();
      expect(container.querySelector("img")).toHaveAttribute("src", THUMB);
      expect(screen.queryByText("Source attached · 3 passages")).toBeNull();
      expect(screen.queryByRole("button", { name: "Remove source (3 passages) ×" })).toBeNull();
    });

    it("no snip chip without a thumbnail", () => {
      const { container } = render(<Composer value="" onChange={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onAttach={vi.fn()} onMic={vi.fn()} busy={false} disabled={false} snipThumb={null} />);
      expect(container.querySelector("img")).toBeNull();
      expect(screen.queryByText("Screenshot · sent to Claude if connected")).toBeNull();
    });
  });
  describe("compact", () => {
    const base = { onChange: vi.fn(), onSend: vi.fn(), onStop: vi.fn(), onAttach: vi.fn(), onMic: vi.fn(), onSnip: vi.fn(), busy: false, disabled: false };
    const box = () => screen.getByRole("textbox", { name: "Ask Nyx" });
    const buttons = () => ["Attach a file", "Snip a screen area", "Voice", "Send"].map((name) => screen.getByRole("button", { name }));
    let scrollHeight = 36;
    beforeEach(() => {
      scrollHeight = 36;
      vi.spyOn(HTMLTextAreaElement.prototype, "scrollHeight", "get").mockImplementation(() => scrollHeight);
    });
    afterEach(() => { vi.restoreAllMocks(); });

    it("composer is one row: input and icon buttons share a line until the text wraps", () => {
      const { rerender } = render(<Composer {...base} value="short" compact />);
      const input = box();
      for (const b of buttons()) expect(b.parentElement).toBe(input.parentElement);
      input.focus();

      // The text wraps: the current two-row layout, with the same (still focused) input.
      scrollHeight = 60;
      rerender(<Composer {...base} value={"a long question ".repeat(8)} compact />);
      expect(box()).toBe(input);
      expect(document.activeElement).toBe(input);
      for (const b of buttons()) expect(b.parentElement).not.toBe(input.parentElement);

      // Sent: an empty draft goes back to one row.
      scrollHeight = 36;
      rerender(<Composer {...base} value="" compact />);
      for (const b of buttons()) expect(b.parentElement).toBe(box().parentElement);
    });

    it("a snip chip sits inline in the one row, its label kept for screen readers", () => {
      render(<Composer {...base} value="" compact snipThumb="data:image/png;base64,AAAA" onDetach={vi.fn()} />);
      const row = box().parentElement!;
      expect(row.querySelector("img")).not.toBeNull();
      expect(row).toContainElement(screen.getByRole("button", { name: "Remove screenshot ×" }));
      expect(screen.getByText("Screenshot · sent to Claude if connected")).toHaveClass("sr-only");
    });

    it("outside compact the composer keeps its two rows and sizes", () => {
      render(<Composer {...base} value="short" />);
      const input = box();
      expect(input).toHaveClass("min-h-[44px]");
      for (const b of buttons()) expect(b.parentElement).not.toBe(input.parentElement);
    });
  });

  it("shows the live draft through DraftLine, so the newest words stay visible", () => {
    setup({ draft: "Draft · and what should I do" });
    expect(screen.getByText("Draft · and what should I do").parentElement).toHaveAttribute("data-draft-tail");
  });
});

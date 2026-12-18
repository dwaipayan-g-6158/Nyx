import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DraftLine } from "./DraftLine";

// The live dictation draft grows to the right and its newest words are the ones that matter, so a line that is
// too long for its row must lose its start, not its end. jsdom has no layout; the pixels are checked in a browser.
describe("DraftLine", () => {
  it("shows the text it is given, as one isolated run so right-to-left languages keep their own order", () => {
    render(<DraftLine>Draft · and what should I do</DraftLine>);
    const text = screen.getByText("Draft · and what should I do");
    expect(text.tagName).toBe("BDI");
  });

  it("clips the start of an overflowing line (the newest words stay) and keeps a short line on the left", () => {
    render(<DraftLine>Draft · hello</DraftLine>);
    const line = screen.getByText("Draft · hello").parentElement!;
    expect(line).toHaveAttribute("data-draft-tail");
    expect(line).toHaveClass("truncate", "text-left", "[direction:rtl]");
  });

  it("flips the clip for a right-to-left language, whose newest words sit on the left", () => {
    render(<DraftLine>{"Draft · مرحبا بالعالم"}</DraftLine>);
    const line = screen.getByText("Draft · مرحبا بالعالم").parentElement!;
    expect(line).toHaveClass("[direction:ltr]");
    expect(line).not.toHaveClass("[direction:rtl]");
  });

  it("renders as the element it is asked to, and keeps the classes it is given", () => {
    render(<DraftLine as="p" className="px-3.5 text-xs">Draft · hi</DraftLine>);
    const line = screen.getByText("Draft · hi").parentElement!;
    expect(line.tagName).toBe("P");
    expect(line).toHaveClass("px-3.5", "text-xs", "truncate");
  });
});

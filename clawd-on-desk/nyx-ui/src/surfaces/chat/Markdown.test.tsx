import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CodeBlock } from "./CodeBlock";
import { Markdown } from "./Markdown";

describe("Markdown", () => {
  it("raw HTML, javascript: links and remote images are inert", () => {
    const { container } = render(<Markdown text={'<img src=x onerror=alert(1)> <script>x</script> [a](javascript:alert(1)) ![t](https://evil.test/x.png)'} />);
    expect(container.querySelector("img, script")).toBeNull();
    const a = container.querySelector("a");
    expect(a?.getAttribute("href") ?? "").not.toMatch(/^javascript:/i);
    expect(fireEvent.click(a ?? container)).toBe(false); // default prevented
  });

  it("an ordinary link is inert too", () => {
    render(<Markdown text="[docs](https://example.com)" />);
    expect(fireEvent.click(screen.getByRole("link", { name: "docs" }))).toBe(false);
  });

  it("renders a GFM table with a header and two rows", () => {
    const { container } = render(<Markdown text={"| Name | Size |\n| --- | --- |\n| a | 1 |\n| b | 2 |"} />);
    expect(container.querySelector("table")).not.toBeNull();
    expect(screen.getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(container.querySelectorAll("tbody tr")).toHaveLength(2);
  });

  it("keeps inline code inline and turns a fence into a code block", () => {
    const { container } = render(<Markdown text={"Use `npm test` here.\n\n```ts\nconst a = 1;\n```"} />);
    expect(container.querySelector("p code")?.textContent).toBe("npm test");
    expect(container.querySelectorAll("pre")).toHaveLength(1);
    expect(container.querySelector("pre code")?.textContent).toContain("const a = 1;");
  });

  it("a ts fence turns highlighted after the chunk loads", async () => {
    const { container } = render(<Markdown text={"```ts\nconst a = 1;\n```"} />);
    await waitFor(() => expect(container.querySelector("span.hljs-keyword")).not.toBeNull());
  });
});

describe("CodeBlock", () => {
  it("renders the plain code first and shows the language", () => {
    const { container } = render(<CodeBlock lang="python" code={"print('hi')"} />);
    expect(container.querySelector("pre code")?.textContent).toBe("print('hi')");
    expect(screen.getByText("python")).toBeInTheDocument();
  });

  it("stays plain for an unknown language", async () => {
    const { container } = render(<CodeBlock lang="cobol" code="MOVE A TO B" />);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.querySelector("pre code span")).toBeNull();
  });
});

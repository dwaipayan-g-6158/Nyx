import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { createMockBridge, fixtureInvoke } from "./mock-bridge";
import { blockingFindings, positiveTabindex, runAxe, tabStops, tabWalkProblems, walkTab } from "./a11y";

describe("runAxe", () => {
  it("reports an unlabelled button as critical", async () => {
    const { container } = render(<button></button>);
    const findings = await runAxe(container);
    expect(findings.find((f) => f.id === "button-name")).toMatchObject({ impact: "critical", nodes: 1 });
    expect(blockingFindings(findings).map((f) => f.id)).toContain("button-name");
  });

  it("returns nothing for a labelled button", async () => {
    const { container } = render(<button>Save</button>);
    expect(await runAxe(container)).toEqual([]);
  });

  it("rejects an empty container", async () => {
    const { container } = render(<></>);
    await expect(runAxe(container)).rejects.toThrow(/empty container/);
  });
});

describe("tabStops and walkTab", () => {
  it("walks a link, a button and a labelled input in order", async () => {
    const { container } = render(
      <div>
        <a href="#top">Top</a>
        <button>Go</button>
        <label>
          Name <input />
        </label>
      </div>,
    );
    const user = userEvent.setup();
    const walked = await walkTab(user, container);
    expect(walked.map((el) => el.tagName)).toEqual(["A", "BUTTON", "INPUT"]);
    expect(walked).toEqual(tabStops(container));
  });

  it("skips disabled, hidden and tabindex=-1 elements", () => {
    const { container } = render(
      <div>
        <button disabled>Off</button>
        <button hidden>Gone</button>
        <div style={{ display: "none" }}>
          <button>Collapsed</button>
        </div>
        <button tabIndex={-1}>Roving</button>
        <input type="hidden" />
        <button>On</button>
      </div>,
    );
    expect(tabStops(container).map((el) => el.textContent)).toEqual(["On"]);
  });

  it("puts positive tabindex first and reports it", () => {
    const { container } = render(
      <div>
        <button>A</button>
        <button tabIndex={2}>B</button>
      </div>,
    );
    expect(tabStops(container).map((el) => el.textContent)).toEqual(["B", "A"]);
    expect(positiveTabindex(container).map((el) => el.textContent)).toEqual(["B"]);
  });
});

describe("tabWalkProblems", () => {
  it("is empty when focus follows the stops, including a stop that forwards focus to a child", async () => {
    const { container } = render(
      <div>
        <button>A</button>
        <div tabIndex={0} onFocus={(e) => e.currentTarget.querySelector("button")?.focus()}>
          <button tabIndex={-1}>Inner</button>
        </div>
      </div>,
    );
    const walked = await walkTab(userEvent.setup(), container);
    expect(walked.map((el) => el.textContent)).toEqual(["A", "Inner"]);
    expect(tabWalkProblems(walked, tabStops(container))).toEqual([]);
  });

  it("reports a stop Tab never reached and focus that went backwards", () => {
    const { container } = render(
      <div>
        <button>A</button>
        <button>B</button>
      </div>,
    );
    const [a, b] = tabStops(container);
    expect(tabWalkProblems([a], [a, b])).toEqual(['Tab never reached button "B"']);
    expect(tabWalkProblems([b, a], [a, b])[0]).toMatch(/went backwards/);
    const outside = document.createElement("button");
    outside.textContent = "Outside";
    document.body.append(outside);
    expect(tabWalkProblems([a, outside], [a, b])[0]).toMatch(/not a tab stop/);
    outside.remove();
  });
});

describe("createMockBridge", () => {
  it("is offline by default but answers app.getInfo and store.read", async () => {
    const bridge = createMockBridge({ surface: "hello" });
    expect(await bridge.app.getInfo()).toMatchObject({ surface: "hello" });
    expect(await bridge.store.read()).toMatchObject({ version: 3 });
    await expect(bridge.invoke("chat", "takeIntent")).rejects.toThrow(/unmocked backend/);
  });

  it("answers fixtures and resolves undefined for absent keys", async () => {
    const bridge = createMockBridge({ invoke: fixtureInvoke({ "tasks.list": [1], "echo.say": (p: unknown) => p }) });
    expect(await bridge.invoke("tasks", "list")).toEqual([1]);
    expect(await bridge.invoke("echo", "say", "hi")).toBe("hi");
    expect(await bridge.invoke("nope", "none")).toBeUndefined();
  });
});

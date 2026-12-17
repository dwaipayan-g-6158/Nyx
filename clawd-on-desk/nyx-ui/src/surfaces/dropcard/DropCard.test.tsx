import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { NyxBridge } from "@/lib/bridge";
import type { DropFile, DropKind } from "@/lib/bridge/pets";
import { actionsFor, planDrop } from "./actions";
import DropCard from "./DropCard";

function file(name: string, kind: DropKind, extra: Partial<DropFile> = {}): DropFile {
  const dot = name.lastIndexOf(".");
  return {
    path: "C:\\" + name,
    name,
    ext: dot >= 0 ? name.slice(dot).toLowerCase() : "",
    kind,
    sizeBytes: 120000,
    tooLarge: false,
    ...extra,
  };
}

type Launch = (payload: unknown) => Promise<unknown>;

function makeBridge(drops: DropFile[][], launch: Launch = async () => ({ ok: true })) {
  const queue = drops.slice();
  const invoke = vi.fn(async (domain: string, method: string, payload?: unknown) => {
    if (domain === "pets" && method === "getDrop") return queue.shift() ?? [];
    if (domain === "chat" && method === "startWithDocument") return launch(payload);
    throw new Error("unexpected call " + domain + "." + method);
  });
  const closeSurface = vi.fn().mockResolvedValue(undefined);
  const listeners = new Set<(data: unknown) => void>();
  const on = (domain: string, event: string, cb: (data: unknown) => void) => {
    if (domain !== "pets" || event !== "drop") return () => {};
    listeners.add(cb);
    return () => listeners.delete(cb);
  };
  const pushDrop = (data: unknown) => act(() => { for (const cb of listeners) cb(data); });
  const bridge = { invoke, on, app: { closeSurface } } as unknown as NyxBridge;
  return { bridge, invoke, closeSurface, pushDrop };
}

const actionButtons = () =>
  screen.getAllByRole("button").filter((button) => button.getAttribute("aria-label") !== "Close");

describe("actionsFor", () => {
  it("offers pdf, docx and plain-text actions by extension", () => {
    expect(actionsFor("document", ".pdf")).toEqual(["summarize", "extract", "ask", "risks"]);
    expect(actionsFor("document", ".docx")).toEqual(["summarize", "extract", "ask", "risks", "rewrite"]);
    expect(actionsFor("document", ".txt")).toEqual(["summarize", "extract", "ask", "rewrite", "translate"]);
    expect(actionsFor("document", ".md")).toEqual(["summarize", "extract", "ask", "rewrite", "translate"]);
  });

  it("keeps spreadsheets to the three actions the model can only narrate", () => {
    expect(actionsFor("spreadsheet", ".xlsx")).toEqual(["summarize", "extract", "ask"]);
    expect(actionsFor("spreadsheet", ".csv")).toEqual(["summarize", "extract", "ask"]);
  });

  it("offers images only the OCR-text actions", () => {
    expect(actionsFor("image", ".png")).toEqual(["extract", "ask", "translate"]);
  });

  it("offers nothing for unsupported files or an unknown document extension", () => {
    expect(actionsFor("unsupported", ".exe")).toEqual([]);
    expect(actionsFor("document", ".__proto__")).toEqual([]);
  });
});

describe("planDrop", () => {
  it("takes the actions from the first usable file and applies them to every file of that kind", () => {
    const plan = planDrop([file("a.pdf", "document"), file("photo.png", "image"), file("b.pdf", "document")]);
    expect(plan.status).toBe("ready");
    if (plan.status !== "ready") return;
    expect(plan.targets.map((f) => f.name)).toEqual(["a.pdf", "b.pdf"]);
    expect(plan.actions).toEqual(["summarize", "extract", "ask", "risks"]);
    expect(plan.skipped.map((s) => s.file.name)).toEqual(["photo.png"]);
  });

  it("skips a leading too-large or unsupported file and uses the next usable one", () => {
    const plan = planDrop([
      file("huge.pdf", "document", { tooLarge: true }),
      file("setup.exe", "unsupported"),
      file("notes.txt", "document"),
    ]);
    expect(plan.status).toBe("ready");
    if (plan.status !== "ready") return;
    expect(plan.primary.name).toBe("notes.txt");
    expect(plan.skipped.map((s) => s.reason)).toEqual(["too-large", "unsupported"]);
  });

  it("reports too-large, unsupported and empty drops", () => {
    expect(planDrop([file("huge.pdf", "document", { tooLarge: true })]).status).toBe("too-large");
    expect(planDrop([file("setup.exe", "unsupported", { tooLarge: true })]).status).toBe("unsupported");
    expect(planDrop([file("setup.exe", "unsupported")]).status).toBe("unsupported");
    expect(planDrop([]).status).toBe("empty");
  });
});

describe("DropCard", () => {
  it("shows the four pdf actions and starts the chosen one, then closes the card", async () => {
    const { bridge, invoke, closeSurface } = makeBridge([[file("Report.pdf", "document")]]);
    render(<DropCard bridge={bridge} />);
    expect(await screen.findByText("Report.pdf")).toBeInTheDocument();
    expect(actionButtons().map((b) => b.textContent)).toEqual([
      "Summarize",
      "Key points",
      "Ask about it",
      "Identify risks",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Identify risks" }));
    await waitFor(() => expect(closeSurface).toHaveBeenCalledTimes(1));
    expect(invoke).toHaveBeenCalledWith("chat", "startWithDocument", { paths: ["C:\\Report.pdf"], action: "risks" });
    const order = invoke.mock.invocationCallOrder;
    expect(order[order.length - 1]).toBeLessThan(closeSurface.mock.invocationCallOrder[0]);
  });

  it("sends every file of the first file's kind and lists the rest as skipped", async () => {
    const { bridge, invoke } = makeBridge([
      [file("One.pdf", "document"), file("Two.pdf", "document"), file("Photo.png", "image")],
    ]);
    render(<DropCard bridge={bridge} />);
    await screen.findByText(/One\.pdf/);
    expect(actionButtons()).toHaveLength(4);
    expect(screen.getByText(/Skipped/)).toHaveTextContent("Photo.png");
    fireEvent.click(screen.getByRole("button", { name: "Summarize" }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("chat", "startWithDocument", {
        paths: ["C:\\One.pdf", "C:\\Two.pdf"],
        action: "summarize",
      }),
    );
  });

  it("explains a file over 10 MB and offers no actions", async () => {
    const { bridge } = makeBridge([[file("Big.pdf", "document", { sizeBytes: 12 * 1024 * 1024, tooLarge: true })]]);
    render(<DropCard bridge={bridge} />);
    expect(await screen.findByText("Nyx reads files under 10 MB")).toBeInTheDocument();
    expect(actionButtons()).toHaveLength(0);
  });

  it("explains an unsupported file and offers no actions", async () => {
    const { bridge } = makeBridge([[file("setup.exe", "unsupported")]]);
    render(<DropCard bridge={bridge} />);
    expect(await screen.findByText(/can.t read this kind of file/i)).toBeInTheDocument();
    expect(actionButtons()).toHaveLength(0);
  });

  it("tells the owner when nothing was dropped", async () => {
    const { bridge } = makeBridge([[]]);
    render(<DropCard bridge={bridge} />);
    expect(await screen.findByText("Nothing to read yet")).toBeInTheDocument();
    expect(actionButtons()).toHaveLength(0);
  });

  it("shows a load error instead of a blank card", async () => {
    const invoke = vi.fn().mockRejectedValue(new Error("sender not allowed"));
    const bridge = { invoke, on: () => () => {}, app: { closeSurface: vi.fn() } } as unknown as NyxBridge;
    render(<DropCard bridge={bridge} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("sender not allowed");
  });

  it("keeps the card open and shows the reason when the chat answers ok: false", async () => {
    const { bridge, closeSurface } = makeBridge(
      [[file("Report.pdf", "document")]],
      async () => ({ ok: false, error: "Turn on Try the new chat in Settings" }),
    );
    render(<DropCard bridge={bridge} />);
    fireEvent.click(await screen.findByRole("button", { name: "Summarize" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Turn on Try the new chat in Settings");
    expect(closeSurface).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Summarize" })).toBeEnabled();
  });

  it("keeps the card open and shows the reason when the chat rejects", async () => {
    const { bridge, closeSurface } = makeBridge([[file("Scan.png", "image")]], async () => {
      throw new Error("No readable text found in Scan.png");
    });
    render(<DropCard bridge={bridge} />);
    fireEvent.click(await screen.findByRole("button", { name: "Extract text" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No readable text found in Scan.png");
    expect(closeSurface).not.toHaveBeenCalled();
  });

  it("disables every action while the document is being read", async () => {
    let finish: (value: unknown) => void = () => {};
    const { bridge, closeSurface } = makeBridge(
      [[file("Report.pdf", "document")]],
      () => new Promise((resolve) => { finish = resolve; }),
    );
    render(<DropCard bridge={bridge} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ask about it" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Summarize" })).toBeDisabled());
    expect(screen.getByRole("status")).toHaveTextContent("Report.pdf");
    expect(closeSurface).not.toHaveBeenCalled();
    finish({ ok: true });
    await waitFor(() => expect(closeSurface).toHaveBeenCalledTimes(1));
  });

  it("picks up a second drop when the window is focused again", async () => {
    const { bridge, invoke } = makeBridge([[file("First.pdf", "document")], [file("Second.xlsx", "spreadsheet")]]);
    render(<DropCard bridge={bridge} />);
    await screen.findByText("First.pdf");
    fireEvent.focus(window);
    expect(await screen.findByText("Second.xlsx")).toBeInTheDocument();
    expect(actionButtons()).toHaveLength(3);
    // A focus with no new drop keeps what is on screen (getDrop is take-once).
    fireEvent.focus(window);
    await waitFor(() => expect(invoke.mock.calls.filter((c) => c[1] === "getDrop")).toHaveLength(3));
    expect(screen.getByText("Second.xlsx")).toBeInTheDocument();
  });

  it("shows a second drop pushed as pets:drop while the card is open, ignoring empty pushes", async () => {
    const { bridge, pushDrop } = makeBridge([[file("First.pdf", "document")]]);
    render(<DropCard bridge={bridge} />);
    await screen.findByText("First.pdf");
    pushDrop([]);
    pushDrop("nope");
    expect(screen.getByText("First.pdf")).toBeInTheDocument();
    pushDrop([file("Second.xlsx", "spreadsheet")]);
    expect(await screen.findByText("Second.xlsx")).toBeInTheDocument();
    expect(actionButtons()).toHaveLength(3);
  });

  it("closes from the Close button", async () => {
    const { bridge, closeSurface } = makeBridge([[file("Report.pdf", "document")]]);
    render(<DropCard bridge={bridge} />);
    await screen.findByText("Report.pdf");
    fireEvent.click(within(document.body).getByRole("button", { name: "Close" }));
    expect(closeSurface).toHaveBeenCalledTimes(1);
  });
});

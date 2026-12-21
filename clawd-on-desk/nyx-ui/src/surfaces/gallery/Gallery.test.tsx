import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { NyxBridge } from "@/lib/bridge";
import type { GalleryPage, GalleryPet, InstallResult } from "@/lib/bridge/pets";
import petsActions from "../palette/actions/pets";
import Gallery from "./Gallery";

function pet(index: number, extra: Partial<GalleryPet> = {}): GalleryPet {
  const slug = "pet-" + index;
  return {
    slug,
    displayName: "Pet " + index,
    kind: "creature",
    submittedBy: "maker" + index,
    zipUrl: "https://assets.petdex.dev/pets/" + slug + ".zip",
    spritesheetUrl: "https://assets.petdex.dev/pets/" + slug + ".webp",
    atlasVersion: index % 10 === 0 ? 2 : 1,
    ...extra,
  };
}

const ALL = Array.from({ length: 45 }, (_, i) => pet(i + 1));

function pageOf(pets: GalleryPet[], offset: number, limit: number, total = pets.length): GalleryPage {
  return { generatedAt: "2026-12-01T00:00:00Z", total, offset, limit, pets: pets.slice(offset, offset + limit) };
}

type Handler = (payload: any) => unknown;

function makeBridge(handlers: { galleryList?: Handler; galleryPreview?: Handler; galleryInstall?: Handler } = {}) {
  const defaults: Record<string, Handler> = {
    galleryList: (payload) => pageOf(ALL, payload.offset ?? 0, payload.limit ?? 30),
    galleryPreview: () => ({ dataUrl: "data:image/webp;base64,AAAA" }),
    galleryInstall: (): InstallResult => ({ status: "ok" }),
  };
  const invoke = vi.fn(async (domain: string, method: string, payload?: unknown) => {
    const handler = (handlers as Record<string, Handler | undefined>)[method] ?? defaults[method];
    if (domain !== "pets" || !handler) throw new Error("unexpected call " + domain + "." + method);
    return handler(payload);
  });
  const closeSurface = vi.fn().mockResolvedValue(undefined);
  const bridge = { invoke, app: { closeSurface } } as unknown as NyxBridge;
  return { bridge, invoke };
}

const listCalls = (invoke: ReturnType<typeof makeBridge>["invoke"]) =>
  invoke.mock.calls.filter((call) => call[1] === "galleryList").map((call) => call[2]);

async function loaded(bridge: NyxBridge) {
  render(<Gallery bridge={bridge} />);
  fireEvent.click(screen.getByRole("button", { name: "Load gallery" }));
  await screen.findByText("Pet 1");
}

describe("Gallery", () => {
  it("is reachable from the command palette", () => {
    expect(petsActions).toEqual([
      {
        id: "pets.gallery",
        title: "Browse pets",
        section: "Pets",
        keywords: ["pet", "gallery", "petdex"],
        invoke: { domain: "app", method: "openSurface", payload: { id: "gallery" } },
      },
    ]);
  });

  it("fetches nothing on mount and offers to load the gallery", () => {
    const { bridge, invoke } = makeBridge();
    render(<Gallery bridge={bridge} />);
    expect(screen.getByText("Browse pets from petdex.dev")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load gallery" })).toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("lists thirty pets with a v2 badge where it applies, and Next asks for offset 30", async () => {
    const { bridge, invoke } = makeBridge();
    await loaded(bridge);
    expect(listCalls(invoke)).toEqual([{ offset: 0, limit: 30 }]);
    expect(screen.getAllByRole("listitem")).toHaveLength(30);
    expect(screen.getAllByText("v2")).toHaveLength(3);
    expect(screen.getByText("1\u201330 of 45")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Pet 31");
    expect(listCalls(invoke)[1]).toEqual({ offset: 30, limit: 30 });
    expect(screen.getAllByRole("listitem")).toHaveLength(15);
    expect(screen.getByText("31\u201345 of 45")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    await screen.findByText("Pet 1");
    expect(listCalls(invoke)[2]).toEqual({ offset: 0, limit: 30 });
  });

  it("searches from page one after a short pause", async () => {
    const { bridge, invoke } = makeBridge({
      galleryList: (p) => pageOf(p.query ? ALL.filter((x) => x.displayName.toLowerCase().includes(String(p.query).toLowerCase())) : ALL, p.offset ?? 0, p.limit),
    });
    await loaded(bridge);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Pet 31");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search pets" }), { target: { value: "Pet 4" } });
    await waitFor(() => expect(listCalls(invoke)).toContainEqual({ query: "Pet 4", offset: 0, limit: 30 }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(7));
    expect(screen.getByText("1\u20137 of 7")).toBeInTheDocument();
  });

  it("says so when a search finds nothing", async () => {
    const { bridge } = makeBridge({ galleryList: (p) => (p.query ? pageOf([], 0, 30) : pageOf(ALL, 0, 30)) });
    await loaded(bridge);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search pets" }), { target: { value: "zzz" } });
    expect(await screen.findByText(/No pets match/)).toHaveTextContent("zzz");
  });

  it("clears the search on Escape instead of closing the window", async () => {
    const { bridge } = makeBridge();
    await loaded(bridge);
    const box = screen.getByRole("searchbox", { name: "Search pets" });
    fireEvent.change(box, { target: { value: "abc" } });
    const notPrevented = fireEvent.keyDown(box, { key: "Escape" });
    expect(notPrevented).toBe(false);
    expect(box).toHaveValue("");
    // With nothing left to clear Escape is left for the shell, which closes the window.
    expect(fireEvent.keyDown(box, { key: "Escape" })).toBe(true);
  });

  it("clears the search from its Clear button and shows the full list again", async () => {
    const { bridge, invoke } = makeBridge({ galleryList: (p) => pageOf(p.query ? [pet(77, { displayName: "Bravo" })] : ALL, 0, 30) });
    await loaded(bridge);
    const box = screen.getByRole("searchbox", { name: "Search pets" });
    expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();
    fireEvent.change(box, { target: { value: "bra" } });
    await screen.findByText("Bravo");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    await screen.findByText("Pet 1");
    expect(box).toHaveValue("");
    expect(listCalls(invoke)[listCalls(invoke).length - 1]).toEqual({ offset: 0, limit: 30 });
  });

  it("ignores a slow answer to an older search", async () => {
    let releaseFirst: (page: GalleryPage) => void = () => {};
    const { bridge } = makeBridge({
      galleryList: (p) => {
        if (p.query === "a") return new Promise((resolve) => { releaseFirst = resolve; });
        return p.query === "b" ? pageOf([pet(77, { displayName: "Bravo" })], 0, 30) : pageOf(ALL, 0, 30);
      },
    });
    await loaded(bridge);
    const box = screen.getByRole("searchbox", { name: "Search pets" });
    fireEvent.change(box, { target: { value: "a" } });
    fireEvent.submit(box.closest("form")!);
    fireEvent.change(box, { target: { value: "b" } });
    fireEvent.submit(box.closest("form")!);
    await screen.findByText("Bravo");
    await act(async () => releaseFirst(pageOf([pet(88, { displayName: "Alpha" })], 0, 30)));
    expect(screen.queryByText("Alpha")).not.toBeInTheDocument();
    expect(screen.getByText("Bravo")).toBeInTheDocument();
  });

  it("previews every pet on the page by itself, three at a time, without a click", async () => {
    let inFlight = 0;
    let most = 0;
    const { bridge, invoke } = makeBridge({
      galleryPreview: async () => {
        inFlight += 1;
        most = Math.max(most, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 1));
        inFlight -= 1;
        return { dataUrl: "data:image/webp;base64,AAAA" };
      },
    });
    await loaded(bridge);
    const shown = await screen.findByRole("img", { name: "Preview of Pet 1" });
    await waitFor(() => expect(invoke.mock.calls.filter((call) => call[1] === "galleryPreview")).toHaveLength(30));
    expect(most).toBeLessThanOrEqual(3);
    // jsdom cannot decode the sheet, so the tile keeps the whole atlas and crops it with CSS.
    const sheet = shown.querySelector("img") as HTMLImageElement;
    expect(sheet).toHaveAttribute("src", "data:image/webp;base64,AAAA");
    expect(sheet.style.height).toBe("900%");
    const v2 = await screen.findByRole("img", { name: "Preview of Pet 10" });
    expect((v2.querySelector("img") as HTMLImageElement).style.height).toBe("1100%");
  });

  it("offers no preview for a pet without a spritesheet", async () => {
    const { bridge, invoke } = makeBridge({
      galleryList: () => pageOf([pet(1, { spritesheetUrl: null }), pet(2)], 0, 30),
    });
    await loaded(bridge);
    expect(await screen.findByRole("img", { name: "Preview of Pet 2" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preview Pet 1" })).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Preview of Pet 1" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Install Pet 1" })).toBeEnabled();
    expect(invoke.mock.calls.filter((call) => call[1] === "galleryPreview").map((call) => call[2])).toEqual([{ slug: "pet-2" }]);
  });

  it("ignores a preview from a page that is no longer on screen", async () => {
    let releaseSlow: (value: unknown) => void = () => {};
    let pet2Calls = 0;
    const { bridge } = makeBridge({
      galleryPreview: (p) => {
        if (p.slug !== "pet-2") return { dataUrl: "data:image/webp;base64,AAAA" };
        pet2Calls += 1;
        return pet2Calls === 1
          ? new Promise((resolve) => { releaseSlow = resolve; })
          : { dataUrl: "data:image/webp;base64,CCCC" };
      },
    });
    await loaded(bridge);
    await screen.findByRole("img", { name: "Preview of Pet 1" });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Pet 31");
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    await screen.findByText("Pet 1");
    const fresh = await screen.findByRole("img", { name: "Preview of Pet 2" });
    await act(async () => releaseSlow({ dataUrl: "data:image/webp;base64,BBBB" }));
    expect(fresh.querySelector("img")).toHaveAttribute("src", "data:image/webp;base64,CCCC");
  });

  it("leaves a tile whose thumbnail failed clickable, quietly, and loads it on click", async () => {
    let attempts = 0;
    const { bridge } = makeBridge({
      galleryList: () => pageOf([pet(1)], 0, 30),
      galleryPreview: () => {
        attempts += 1;
        if (attempts === 1) throw new Error("Pet preview timed out");
        return { dataUrl: "data:image/webp;base64,AAAA" };
      },
    });
    await loaded(bridge);
    const retry = await screen.findByRole("button", { name: "Preview Pet 1" });
    await waitFor(() => expect(retry).toBeEnabled());
    expect(screen.queryByText(/Pet preview timed out/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Preview Pet 1" }));
    expect(await screen.findByRole("img", { name: "Preview of Pet 1" })).toBeInTheDocument();
  });

  it("disables Install while it runs, then confirms the switch", async () => {
    let finish: (value: InstallResult) => void = () => {};
    const { bridge, invoke } = makeBridge({ galleryInstall: () => new Promise((resolve) => { finish = resolve; }) });
    await loaded(bridge);
    fireEvent.click(screen.getByRole("button", { name: "Install Pet 2" }));
    const pending = await screen.findByRole("button", { name: "Installing Pet 2" });
    expect(pending).toBeDisabled();
    expect(screen.getByRole("button", { name: "Install Pet 3" })).toBeDisabled();
    expect(invoke).toHaveBeenCalledWith("pets", "galleryInstall", { slug: "pet-2" });
    await act(async () => finish({ status: "ok", themeId: "codex-pet-pet-2" }));
    expect(await screen.findByText("Installed and switched to Pet 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pet 2 is installed" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Install Pet 3" })).toBeEnabled();
  });

  it("shows an install error with its message and a way to try again", async () => {
    let attempts = 0;
    const { bridge } = makeBridge({
      galleryInstall: (): InstallResult => {
        attempts += 1;
        return attempts === 1 ? { status: "error", message: "Pet download timed out after 20 s" } : { status: "ok" };
      },
    });
    await loaded(bridge);
    fireEvent.click(screen.getByRole("button", { name: "Install Pet 2" }));
    expect(await screen.findByText(/Pet download timed out after 20 s/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(await screen.findByText("Installed and switched to Pet 2")).toBeInTheDocument();
    expect(screen.queryByText(/timed out/)).not.toBeInTheDocument();
  });

  it("treats a cancelled install as neutral and a rejected install as an error", async () => {
    const results: Array<() => InstallResult> = [
      () => ({ status: "cancel" }),
      () => { throw new Error("sender not allowed"); },
    ];
    const { bridge } = makeBridge({ galleryInstall: () => results.shift()!() });
    await loaded(bridge);
    fireEvent.click(screen.getByRole("button", { name: "Install Pet 2" }));
    expect(await screen.findByText("Install cancelled")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Install Pet 2" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Install Pet 2" }));
    expect(await screen.findByText(/sender not allowed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Try again/ })).toBeEnabled();
  });

  it("says the gallery is unavailable offline and loads on retry", async () => {
    let attempts = 0;
    const { bridge } = makeBridge({
      galleryList: (p) => {
        attempts += 1;
        if (attempts === 1) throw new Error("getaddrinfo ENOTFOUND petdex.dev");
        return pageOf(ALL, p.offset ?? 0, p.limit);
      },
    });
    render(<Gallery bridge={bridge} />);
    fireEvent.click(screen.getByRole("button", { name: "Load gallery" }));
    expect(await screen.findByText("Gallery unavailable offline")).toBeInTheDocument();
    expect(screen.getByText(/ENOTFOUND/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Pet 1")).toBeInTheDocument();
    expect(screen.queryByText("Gallery unavailable offline")).not.toBeInTheDocument();
  });

  it("keeps the current page and says so when a later page fails", async () => {
    const { bridge } = makeBridge({
      galleryList: (p) => {
        if (p.offset === 30) throw new Error("Petdex manifest timed out after 20 s");
        return pageOf(ALL, p.offset ?? 0, p.limit);
      },
    });
    await loaded(bridge);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Petdex manifest timed out after 20 s");
    expect(screen.getByText("Pet 1")).toBeInTheDocument();
  });
});

import { act, fireEvent, render, screen } from "@testing-library/react";
import { lazy } from "react";
import { describe, expect, it, vi } from "vitest";
import { App, type LazySurface } from "@/App";
import type { RawNyx } from "@/lib/bridge";
import { SURFACE_REGISTRY, surfaceIdFromPath } from "@/surfaces/registry";

function rawNyx(surface: string) {
  const invoke = vi.fn(async (domain: string, method: string) => {
    if (domain === "app" && method === "getInfo") return { version: "0.19.2", platform: "win32", sidecarUrl: "http://127.0.0.1:18765", surface };
    return undefined;
  });
  const raw: RawNyx = { surface, invoke, on: () => () => {} };
  return { raw, invoke };
}

function fakeSurfaces(ids: string[]): Record<string, LazySurface> {
  return Object.fromEntries(ids.map((id) => [id, lazy(async () => ({ default: () => <p>surface {id}</p> }))]));
}

describe("surface registry", () => {
  it("discovers hello from its directory", async () => {
    expect(Object.keys(SURFACE_REGISTRY)).toContain("hello");
    const mod = await SURFACE_REGISTRY.hello();
    expect(typeof mod.default).toBe("function");
  });
  it("maps only <id>/index.tsx paths to ids", () => {
    expect(surfaceIdFromPath("./chat/index.tsx")).toBe("chat");
    expect(surfaceIdFromPath("./tools-panel/index.tsx")).toBe("tools-panel");
    expect(surfaceIdFromPath("./Chat/index.tsx")).toBeNull();
    expect(surfaceIdFromPath("./chat/Other.tsx")).toBeNull();
  });
});

describe("App", () => {
  it("renders the surface inside data-nyx-surface after a visible loading state", async () => {
    const { raw } = rawNyx("hello");
    const { container } = render(<App search="?surface=hello" win={{ nyx: raw }} />);
    expect(screen.getByRole("status").textContent).toMatch(/Loading/);
    await screen.findByText("Nyx 0.19.2");
    const host = container.querySelector('[data-nyx-surface="hello"]');
    expect(host).not.toBeNull();
    expect(host!.childElementCount).toBeGreaterThan(0);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("has the radial ring on screen in its first render: a lazy chunk is held back 300 ms by React's Suspense reveal throttle", () => {
    const { raw } = rawNyx("radial");
    render(<App search="?surface=radial" win={{ nyx: raw }} />);
    expect(screen.getByRole("menu", { name: "Nyx quick actions" })).toBeInTheDocument();
  });

  it("shows nothing while a quiet surface (the radial ring, a transparent window) loads, and the label for any other", async () => {
    const never = lazy(() => new Promise<never>(() => {}));
    const { raw } = rawNyx("radial");
    const { unmount } = render(<App search="?surface=radial" win={{ nyx: raw }} surfaces={{ radial: never }} />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText(/Loading/)).toBeNull();
    unmount();
    render(<App search="?surface=demo" win={{ nyx: rawNyx("demo").raw }} surfaces={{ demo: never }} />);
    expect(screen.getByRole("status").textContent).toMatch(/Loading/);
  });

  it("shows an alert for an unknown surface or a missing bridge", () => {
    const { unmount } = render(<App search="?surface=nope" win={{}} />);
    expect(screen.getByRole("alert").textContent).toMatch(/No surface named "nope"/);
    unmount();
    render(<App search="?surface=hello" win={{}} />);
    expect(screen.getByRole("alert").textContent).toMatch(/window\.nyx is not available/);
  });

  it("Escape closes the surface unless a handler prevented it", async () => {
    const { raw, invoke } = rawNyx("demo");
    render(<App search="?surface=demo" win={{ nyx: raw }} surfaces={fakeSurfaces(["demo"])} />);
    await screen.findByText("surface demo");
    const prevent = (e: KeyboardEvent) => e.preventDefault();
    document.addEventListener("keydown", prevent);
    fireEvent.keyDown(document.body, { key: "Escape" });
    document.removeEventListener("keydown", prevent);
    expect(invoke).not.toHaveBeenCalledWith("app", "closeSurface", undefined);
    await act(async () => { fireEvent.keyDown(document.body, { key: "Escape" }); });
    expect(invoke).toHaveBeenCalledWith("app", "closeSurface", undefined);
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(invoke.mock.calls.filter(([, m]) => m === "closeSurface")).toHaveLength(1);
  });

  it("Escape never closes onboarding", async () => {
    const { raw, invoke } = rawNyx("onboarding");
    render(<App search="?surface=onboarding" win={{ nyx: raw }} surfaces={fakeSurfaces(["onboarding"])} />);
    await screen.findByText("surface onboarding");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(invoke).not.toHaveBeenCalledWith("app", "closeSurface", undefined);
  });
});

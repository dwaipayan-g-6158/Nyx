import { Suspense, lazy, useEffect, useMemo, type ComponentType, type LazyExoticComponent } from "react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TooltipProvider } from "@/components/ui/tooltip";
import { createBridge, getRawBridge, type NyxBridge, type RawNyx } from "@/lib/bridge";
import Radial from "@/surfaces/radial";
import { SURFACE_REGISTRY, type SurfaceProps } from "@/surfaces/registry";

export type LazySurface = LazyExoticComponent<ComponentType<SurfaceProps>>;
export type SurfaceComponent = LazySurface | ComponentType<SurfaceProps>;

// The radial ring is on screen the moment its window is, so it ships in this chunk. As a lazy chunk it suspended on
// the first render, and React holds a boundary's content back until 300 ms after the fallback it just showed (its
// Suspense reveal throttle): the ring came up 300 ms late.
const EAGER_SURFACES: Record<string, ComponentType<SurfaceProps>> = { radial: Radial };

// Built once per bundle load; every other surface stays its own lazy chunk.
const DEFAULT_SURFACES: Record<string, SurfaceComponent> = {
  ...Object.fromEntries(Object.entries(SURFACE_REGISTRY).filter(([id]) => !Object.hasOwn(EAGER_SURFACES, id)).map(([id, load]) => [id, lazy(load)])),
  ...EAGER_SURFACES,
};

// Surfaces that show nothing while their chunk loads: their window is transparent, so a "Loading..." card would be a
// visible box that vanishes a moment later.
const QUIET_WHILE_LOADING = new Set(["radial"]);

// Surfaces where Escape must not close the window (a mid-download wizard).
const ESCAPE_KEEPS_OPEN = new Set(["onboarding"]);

export function ErrorCard({ title, message }: { title: string; message: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card role="alert" className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{message}</CardDescription>
        </CardHeader>
      </Card>
    </main>
  );
}

export function SurfaceLoading() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-screen items-center justify-center p-4 text-sm text-muted-foreground">
      Loading...
    </div>
  );
}

function useEscapeToClose(bridge: NyxBridge | null, id: string) {
  useEffect(() => {
    if (!bridge || ESCAPE_KEEPS_OPEN.has(id)) return;
    // Window, bubble phase: a surface that handles Escape itself calls preventDefault.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      void bridge.app.closeSurface().catch(() => {});
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bridge, id]);
}

export function App({
  search,
  win,
  surfaces = DEFAULT_SURFACES,
}: {
  search: string;
  win: { nyx?: RawNyx };
  surfaces?: Record<string, SurfaceComponent>;
}) {
  const id = new URLSearchParams(search).get("surface") ?? "";
  const Surface = Object.hasOwn(surfaces, id) ? surfaces[id] : null;
  const result = useMemo(() => {
    try {
      return { bridge: createBridge(getRawBridge(win)), error: null };
    } catch (err) {
      return { bridge: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [win]);
  useEscapeToClose(Surface ? result.bridge : null, id);

  if (!Surface) return <ErrorCard title="Unknown surface" message={`No surface named "${id}".`} />;
  if (!result.bridge) return <ErrorCard title="Nyx bridge missing" message={result.error ?? ""} />;

  return (
    <TooltipProvider>
      <Suspense fallback={QUIET_WHILE_LOADING.has(id) ? null : <SurfaceLoading />}>
        <div data-nyx-surface={id}>
          <Surface bridge={result.bridge} />
        </div>
      </Suspense>
    </TooltipProvider>
  );
}

import { StrictMode, Suspense, lazy, type ComponentType, type LazyExoticComponent } from "react";
import { createRoot } from "react-dom/client";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createBridge, getRawBridge, type NyxBridge } from "@/lib/bridge";
import "@/styles/globals.css";

// One lazy entry per surface id (contract C4); teams add their own line.
const SURFACES: Record<string, LazyExoticComponent<ComponentType<{ bridge: NyxBridge }>>> = {
  hello: lazy(() => import("./surfaces/hello/Hello")),
};

function ErrorCard({ title, message }: { title: string; message: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{message}</CardDescription>
        </CardHeader>
      </Card>
    </main>
  );
}

function App() {
  const id = new URLSearchParams(window.location.search).get("surface") ?? "";
  const Surface = Object.hasOwn(SURFACES, id) ? SURFACES[id] : null;
  if (!Surface) return <ErrorCard title="Unknown surface" message={`No surface named "${id}".`} />;

  let bridge: NyxBridge;
  try {
    bridge = createBridge(getRawBridge(window));
  } catch (err) {
    return <ErrorCard title="Nyx bridge missing" message={err instanceof Error ? err.message : String(err)} />;
  }

  return (
    <Suspense fallback={null}>
      <Surface bridge={bridge} />
    </Suspense>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

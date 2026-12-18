import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/App";
import { initA11y } from "@/lib/a11y";
import { createBridge, getRawBridge } from "@/lib/bridge";
import { markSurface } from "@/lib/surface-mark";
import "@/styles/globals.css";
import "@/styles/surface-clear.css";

markSurface(window.location.search, document.documentElement);

// Theme, contrast and motion from the stored settings, for every surface (A2 R1).
try {
  void initA11y(createBridge(getRawBridge(window)));
} catch {
  // No bridge: App shows the error card.
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App search={window.location.search} win={window} />
  </StrictMode>,
);

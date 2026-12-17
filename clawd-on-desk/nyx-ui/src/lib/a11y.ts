// Theme, contrast and motion attributes on <html>. The stylesheets key off
// data-theme (src/nyx-tokens.css) and data-contrast / data-motion (src/nyx-a11y.css).
import "../../../src/nyx-a11y.css";
import type { NyxBridge } from "@/lib/bridge";

export type A11ySettings = { nyxTheme?: string; nyxHighContrast?: boolean; nyxReducedMotion?: boolean };

function setAttribute(root: HTMLElement, name: string, value: string | null) {
  if (value === null) root.removeAttribute(name);
  else root.setAttribute(name, value);
}

export function applyA11y(root: HTMLElement, s: A11ySettings): void {
  setAttribute(root, "data-theme", s.nyxTheme === "dark" || s.nyxTheme === "light" ? s.nyxTheme : null);
  setAttribute(root, "data-contrast", s.nyxHighContrast === true ? "high" : null);
  setAttribute(root, "data-motion", s.nyxReducedMotion === true ? "reduce" : null);
}

// Reads the stored settings once and applies them; an unreadable snapshot leaves the page as it is.
export async function initA11y(bridge: NyxBridge): Promise<void> {
  try {
    const snapshot = await bridge.settings.getSnapshot();
    if (snapshot && typeof snapshot === "object") applyA11y(document.documentElement, snapshot as A11ySettings);
  } catch {
    // keep the system look
  }
}

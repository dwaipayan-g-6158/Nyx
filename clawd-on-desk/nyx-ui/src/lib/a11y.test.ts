import { afterEach, describe, expect, it } from "vitest";
import { fakeBridge } from "./fake-bridge";
import { applyA11y, initA11y } from "./a11y";

afterEach(() => {
  for (const name of ["data-theme", "data-contrast", "data-motion"]) document.documentElement.removeAttribute(name);
});

describe("applyA11y", () => {
  it("sets the theme, contrast and motion attributes", () => {
    const root = document.documentElement;
    applyA11y(root, { nyxTheme: "dark", nyxHighContrast: true, nyxReducedMotion: true });
    expect(root.dataset.theme).toBe("dark");
    expect(root.dataset.contrast).toBe("high");
    expect(root.dataset.motion).toBe("reduce");
  });

  it("removes all three for system, false and false", () => {
    const root = document.documentElement;
    applyA11y(root, { nyxTheme: "light", nyxHighContrast: true, nyxReducedMotion: true });
    applyA11y(root, { nyxTheme: "system", nyxHighContrast: false, nyxReducedMotion: false });
    expect(root.hasAttribute("data-theme")).toBe(false);
    expect(root.hasAttribute("data-contrast")).toBe(false);
    expect(root.hasAttribute("data-motion")).toBe(false);
  });

  it("treats an unknown theme like system", () => {
    const root = document.documentElement;
    root.dataset.theme = "dark";
    applyA11y(root, { nyxTheme: "sepia" });
    expect(root.hasAttribute("data-theme")).toBe(false);
  });
});

describe("initA11y", () => {
  it("applies the stored snapshot to the document", async () => {
    const bridge = fakeBridge({}, { nyxTheme: "dark", nyxHighContrast: true });
    await initA11y(bridge);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.contrast).toBe("high");
  });

  it("leaves the page alone when the snapshot cannot be read", async () => {
    const bridge = fakeBridge({ "settings.getSnapshot": () => { throw new Error("offline"); } });
    document.documentElement.dataset.theme = "light";
    await expect(initA11y(bridge)).resolves.toBeUndefined();
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});

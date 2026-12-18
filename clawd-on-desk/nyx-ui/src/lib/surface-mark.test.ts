import { describe, expect, it } from "vitest";
import { markSurface } from "./surface-mark";

describe("markSurface", () => {
  it("puts the surface id on <html>, so a surface can style the page before its code has loaded", () => {
    const root = document.createElement("html");
    markSurface("?surface=radial", root);
    expect(root.getAttribute("data-nyx-surface")).toBe("radial");
  });

  it("leaves <html> alone when the address names no surface", () => {
    const root = document.createElement("html");
    markSurface("", root);
    markSurface("?other=1", root);
    expect(root.hasAttribute("data-nyx-surface")).toBe(false);
  });

  it("takes only a plain id, never markup or a selector", () => {
    const root = document.createElement("html");
    markSurface("?surface=" + encodeURIComponent('x"] body{display:none}'), root);
    expect(root.hasAttribute("data-nyx-surface")).toBe(false);
  });
});

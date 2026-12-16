import { describe, expect, it } from "vitest";
import { findInlineScripts } from "./check-dist.mjs";

describe("findInlineScripts", () => {
  it("is 0 for a script with src", () => {
    expect(findInlineScripts('<script src="a.js"></script>')).toBe(0);
  });

  it("counts an inline script", () => {
    expect(findInlineScripts("<script>alert(1)</script>")).toBe(1);
  });

  it("counts only the inline script when a module script is also present", () => {
    expect(findInlineScripts('<script type="module" src="a.js"></script><script>x</script>')).toBe(1);
  });

  it("counts an inline script that has attributes but no src", () => {
    expect(findInlineScripts('<script type="module">import "./a.js"</script>')).toBe(1);
  });
});

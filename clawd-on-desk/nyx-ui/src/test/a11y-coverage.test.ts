import { describe, expect, it } from "vitest";
import { SURFACE_REGISTRY } from "@/surfaces/registry";

// A surface added without an accessibility test would otherwise be skipped without a sound.
const tests = import.meta.glob("../surfaces/*/a11y.test.tsx");

describe("accessibility coverage", () => {
  it("every registered surface has an a11y.test.tsx next to it", () => {
    const covered = Object.keys(tests).map((path) => /^\.\.\/surfaces\/([a-z][a-z0-9-]*)\//.exec(path)?.[1]);
    expect(Object.keys(SURFACE_REGISTRY).filter((id) => !covered.includes(id))).toEqual([]);
  });
});

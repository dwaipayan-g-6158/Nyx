// @vitest-environment node
import { describe, expect, it } from "vitest";
import { modelLabel } from "./engine";

describe("modelLabel", () => {
  it("names the four Claude models the way the owner sees them in Settings", () => {
    expect(modelLabel("claude-haiku-5-5")).toBe("Haiku 5.5");
    expect(modelLabel("claude-sonnet-5-5")).toBe("Sonnet 5.5");
    expect(modelLabel("claude-opus-5-5")).toBe("Opus 5.5");
    expect(modelLabel("claude-fable-5-2")).toBe("Fable 5.2");
  });
  it("gives any other id back unchanged", () => {
    expect(modelLabel("claude-future-9")).toBe("claude-future-9");
    expect(modelLabel("")).toBe("");
  });
});

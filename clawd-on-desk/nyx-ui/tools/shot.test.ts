import { describe, expect, it } from "vitest";
import { parseArgs } from "./shot.mjs";

describe("shot.mjs parseArgs", () => {
  it("reads surface, theme, size, fixture and out", () => {
    expect(parseArgs(["--surface", "chat", "--theme", "light", "--size", "960x680", "--fixture", "f.json", "--out", "x.png"])).toEqual({
      surface: "chat", theme: "light", width: 960, height: 680, fixture: "f.json", out: "x.png",
    });
  });
  it("defaults to dark at 420x640", () => {
    expect(parseArgs(["--surface", "hello"])).toMatchObject({ theme: "dark", width: 420, height: 640, fixture: null, out: null });
  });
  it("rejects bad input", () => {
    expect(() => parseArgs([])).toThrow(/--surface/);
    expect(() => parseArgs(["--surface", "Hello"])).toThrow(/--surface/);
    expect(() => parseArgs(["--surface", "hello", "--theme", "sepia"])).toThrow(/--theme/);
    expect(() => parseArgs(["--surface", "hello", "--size", "big"])).toThrow(/--size/);
    expect(() => parseArgs(["--surface", "hello", "--nope", "1"])).toThrow(/unknown argument/);
    expect(() => parseArgs(["--surface"])).toThrow(/needs a value/);
  });
});

import { describe, expect, it } from "vitest";
import { buildPageUrl, parseArgs } from "./shot.mjs";

describe("shot.mjs parseArgs", () => {
  it("reads surface, theme, size, fixture and out", () => {
    expect(parseArgs(["--surface", "chat", "--theme", "light", "--size", "960x680", "--fixture", "f.json", "--out", "x.png"])).toEqual({
      surface: "chat", theme: "light", width: 960, height: 680, fixture: "f.json", out: "x.png", query: [], clicks: [], dist: null,
    });
  });
  it("defaults to dark at 420x640", () => {
    expect(parseArgs(["--surface", "hello"])).toMatchObject({ theme: "dark", width: 420, height: 640, fixture: null, out: null, query: [], clicks: [], dist: null });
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

describe("shot.mjs --query", () => {
  it("collects key=value pairs in order, and the same key twice", () => {
    expect(parseArgs(["--surface", "settings", "--query", "section=memory", "--query", "tab=notes", "--query", "section=voice"]).query).toEqual([
      ["section", "memory"],
      ["tab", "notes"],
      ["section", "voice"],
    ]);
  });
  it("splits at the first = so a value may contain one, and allows an empty value", () => {
    expect(parseArgs(["--surface", "settings", "--query", "q=a=b", "--query", "flag="]).query).toEqual([["q", "a=b"], ["flag", ""]]);
  });
  it("rejects a pair without a key, without =, or that would replace the surface", () => {
    expect(() => parseArgs(["--surface", "settings", "--query", "section"])).toThrow(/--query/);
    expect(() => parseArgs(["--surface", "settings", "--query", "=x"])).toThrow(/--query/);
    expect(() => parseArgs(["--surface", "settings", "--query", "surface=chat"])).toThrow(/surface/);
  });
});

describe("shot.mjs --click", () => {
  it("collects selectors in the order given", () => {
    expect(parseArgs(["--surface", "settings", "--click", "[role=radio]:nth-of-type(3)", "--click", "button.save"]).clicks).toEqual([
      "[role=radio]:nth-of-type(3)",
      "button.save",
    ]);
  });
  it("rejects an empty selector", () => {
    expect(() => parseArgs(["--surface", "settings", "--click", "  "])).toThrow(/--click/);
  });
});

describe("shot.mjs --dist", () => {
  it("reads a build directory other than ui-dist", () => {
    expect(parseArgs(["--surface", "settings", "--dist", "C:/tmp/ui"]).dist).toBe("C:/tmp/ui");
  });
});

describe("shot.mjs buildPageUrl", () => {
  it("is host.html with the surface and nothing else by default", () => {
    expect(buildPageUrl(4321, "hello", [])).toBe("http://127.0.0.1:4321/host.html?surface=hello");
  });
  it("appends the query pairs after the surface, encoded", () => {
    expect(buildPageUrl(4321, "settings", [["section", "voice"], ["q", "a b&c"]])).toBe(
      "http://127.0.0.1:4321/host.html?surface=settings&section=voice&q=a%20b%26c",
    );
  });
});

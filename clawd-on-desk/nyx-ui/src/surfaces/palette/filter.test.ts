import { describe, expect, it } from "vitest";
import { filterAction } from "./filter";

// cmdk calls filter(value, search, keywords); the palette passes keywords = [title, ...keywords].
const score = (search: string) => filterAction("voice.start", search, ["Start voice conversation", "talk", "microphone"]);

describe("filterAction", () => {
  it("matches everything when nothing is typed", () => {
    expect(score("")).toBe(1);
    expect(score("   ")).toBe(1);
  });

  it("matches the start of a title word, a keyword, or text inside them, in that order of preference", () => {
    const titleWord = score("conv");
    const keyword = score("talk");
    const insideTitle = score("onversa");
    const insideKeyword = score("phone");
    expect(titleWord).toBeGreaterThan(keyword);
    expect(keyword).toBeGreaterThan(insideTitle);
    expect(insideTitle).toBeGreaterThan(insideKeyword);
    expect(insideKeyword).toBeGreaterThan(0);
  });

  it("needs every word the owner typed to match, in any order, ignoring case", () => {
    expect(score("VOICE start")).toBeGreaterThan(0);
    expect(score("voice banana")).toBe(0);
  });

  it("does not match letters scattered through the text", () => {
    expect(score("snip")).toBe(0);
    expect(score("stcv")).toBe(0);
  });

  it("treats a missing title as nothing to match", () => {
    expect(filterAction("x", "a", [])).toBe(0);
  });
});

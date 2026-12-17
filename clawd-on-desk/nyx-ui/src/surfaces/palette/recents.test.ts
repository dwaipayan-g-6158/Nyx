import { describe, expect, it, vi } from "vitest";
import { loadRecents, pushRecent, RECENTS_KEY, saveRecents } from "./recents";

describe("pushRecent", () => {
  it("moves the id to the front without repeating it and keeps five", () => {
    expect(pushRecent(["a", "b", "c", "d", "e"], "c")).toEqual(["c", "a", "b", "d", "e"]);
    expect(pushRecent(["a", "b", "c", "d", "e"], "f")).toEqual(["f", "a", "b", "c", "d"]);
    expect(pushRecent([], "a")).toEqual(["a"]);
    expect(pushRecent(["a", "b", "c"], "d", 2)).toEqual(["d", "a"]);
  });
});

describe("loadRecents", () => {
  it("reads a list of ids", () => {
    expect(loadRecents({ getItem: () => '["a","b"]' })).toEqual(["a", "b"]);
  });

  it("returns nothing for missing, broken or wrongly shaped data", () => {
    expect(loadRecents({ getItem: () => null })).toEqual([]);
    expect(loadRecents({ getItem: () => "{" })).toEqual([]);
    expect(loadRecents({ getItem: () => '{"a":1}' })).toEqual([]);
    expect(loadRecents({ getItem: () => '["a",4,null,"b"]' })).toEqual(["a", "b"]);
    expect(loadRecents({ getItem: () => { throw new Error("denied"); } })).toEqual([]);
  });

  it("keeps at most five", () => {
    expect(loadRecents({ getItem: () => JSON.stringify(["a", "b", "c", "d", "e", "f", "g"]) })).toHaveLength(5);
  });
});

describe("saveRecents", () => {
  it("writes the list under its key and never throws", () => {
    const setItem = vi.fn();
    saveRecents({ setItem }, ["a"]);
    expect(setItem).toHaveBeenCalledWith(RECENTS_KEY, '["a"]');
    expect(() => saveRecents({ setItem: () => { throw new Error("quota"); } }, ["a"])).not.toThrow();
  });
});

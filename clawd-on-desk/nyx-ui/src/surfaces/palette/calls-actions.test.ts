import { describe, expect, it } from "vitest";
import { allActions } from "./registry";

describe("call brief palette actions", () => {
  const byId = Object.fromEntries(allActions.map((a) => [a.id, a]));

  it("offers to take notes without recording anything by itself", () => {
    const action = byId["calls.notes"];
    expect(action.title).toBe("Take notes on this call");
    expect(action.section).toBe("Actions");
    // The host only opens the offer card; recording still needs the Start click there.
    expect(action.invoke).toEqual({ domain: "brief", method: "offer" });
    expect(action.input).toBeUndefined();
    for (const word of ["call", "meeting", "record", "notes", "teams", "zoho", "brief"]) expect(action.keywords).toContain(word);
  });

  it("opens the call briefs", () => {
    const action = byId["calls.open"];
    expect(action.title).toBe("Open call briefs");
    expect(action.invoke).toEqual({ domain: "brief", method: "openBriefs" });
    expect(action.keywords).toEqual(expect.arrayContaining(["call", "brief", "transcript"]));
  });

  it("keeps every action id unique", () => {
    const ids = allActions.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

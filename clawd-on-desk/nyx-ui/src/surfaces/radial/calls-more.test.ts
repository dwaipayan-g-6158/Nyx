import { Headphones } from "lucide-react";
import { describe, expect, it } from "vitest";
import { moreIconFor } from "./items";

describe("the Call briefs entry in the radial More list", () => {
  it("has its own icon, so the rows line up", () => {
    expect(moreIconFor("calls")).toBe(Headphones);
  });
});

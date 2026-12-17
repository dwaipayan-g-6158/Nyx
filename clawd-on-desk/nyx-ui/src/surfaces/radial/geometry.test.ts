import { describe, expect, it } from "vitest";
import { itemPosition } from "./geometry";

describe("itemPosition", () => {
  it("puts the first item at the top and goes clockwise, rounded to 0.1", () => {
    expect(itemPosition(0, 6, 100)).toEqual({ x: 0, y: -100 });
    expect(itemPosition(1, 6, 100)).toEqual({ x: 86.6, y: -50 });
    expect(itemPosition(2, 6, 100)).toEqual({ x: 86.6, y: 50 });
    expect(itemPosition(3, 6, 100)).toEqual({ x: 0, y: 100 });
    expect(itemPosition(4, 6, 100)).toEqual({ x: -86.6, y: 50 });
    expect(itemPosition(5, 6, 100)).toEqual({ x: -86.6, y: -50 });
  });

  it("never returns a negative zero (it would print as -0 in a style)", () => {
    for (const count of [1, 2, 3, 4, 6, 8]) {
      for (let index = 0; index < count; index++) {
        const { x, y } = itemPosition(index, count, 100);
        expect(Object.is(x, -0) || Object.is(y, -0)).toBe(false);
      }
    }
  });

  it("scales with the radius and copes with an empty ring", () => {
    expect(itemPosition(1, 4, 50)).toEqual({ x: 50, y: 0 });
    expect(itemPosition(0, 0, 100)).toEqual({ x: 0, y: 0 });
  });
});

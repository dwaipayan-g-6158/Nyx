// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CTX_SAFETY_TOKENS, estimateTokens } from "./context";
import { planDocumentTurns, sheetStats } from "./documents";

describe("planDocumentTurns", () => {
  it("summarize: 5,000-character chunks, at most 4, truncated, a merge turn, every prompt inside 4096", () => {
    const plan = planDocumentTurns("summarize", "x".repeat(20001));
    expect(plan.mode).toBe("model");
    expect(plan.turns).toHaveLength(4);
    expect(plan.truncated).toBe(true);
    expect(plan.merge).toContain("{{parts}}");
    for (const p of plan.turns) expect(estimateTokens(p) + 768 + CTX_SAFETY_TOKENS).toBeLessThanOrEqual(4096);
    expect(planDocumentTurns("summarize", "short").turns).toHaveLength(1);
    expect(planDocumentTurns("summarize", "short").truncated).toBe(false);
  });
  it('"ask" attaches; rewrite and translate use only the first 5,000 characters', () => {
    expect(planDocumentTurns("ask", "hello").mode).toBe("attach");
    for (const action of ["rewrite", "translate"] as const) {
      const plan = planDocumentTurns(action, "a".repeat(4999) + "bZ" + "c".repeat(100));
      expect(plan.turns).toHaveLength(1);
      expect(plan.truncated).toBe(true);
      expect(plan.turns[0]).toContain("a".repeat(4999) + "b");
      expect(plan.turns[0]).not.toContain("bZ");
      expect(plan.merge).toBeUndefined();
    }
  });
  it("an image's OCR text: Extract text shows the text itself, Ask attaches, Translate uses the first 5,000 characters", () => {
    const extract = planDocumentTurns("extract", "Invoice 42\nTotal 10", "image");
    expect(extract).toMatchObject({ mode: "literal", turns: [], truncated: false });
    expect(planDocumentTurns("extract", "x".repeat(9000), "image").truncated).toBe(true);
    expect(planDocumentTurns("ask", "Invoice 42", "image").mode).toBe("attach");
    const translate = planDocumentTurns("translate", "b".repeat(6000), "image");
    expect(translate.mode).toBe("model");
    expect(translate.turns).toHaveLength(1);
    expect(translate.truncated).toBe(true);
    // The other kinds keep their model plan for the same action.
    expect(planDocumentTurns("extract", "Invoice 42", "text").mode).toBe("model");
  });
  it("a sheet plan puts the computed statistics in the first turn", () => {
    const plan = planDocumentTurns("summarize", "Item,Cost\nA,10\nB,32", "sheet");
    expect(plan.turns[0]).toContain("Cost: count 2, sum 42, min 10, max 32, mean 21");
  });
});

describe("sheetStats", () => {
  it("computes numeric columns of CSV text and of the --read-document xlsx lines", () => {
    expect(sheetStats("Item,Cost\nA,10\nB,32")).toBe("Cost: count 2, sum 42, min 10, max 32, mean 21");
    expect(sheetStats("A1: Item | B1: Cost\nA2: A | B2: 10\nA3: B | B3: 32")).toBe("Cost: count 2, sum 42, min 10, max 32, mean 21");
    expect(sheetStats("sheet1\nA1: Item | B1: Cost\nA2: A | B2: 10\nA3: B | B3: 32")).toBe("Cost: count 2, sum 42, min 10, max 32, mean 21");
  });
  it("handles quoted CSV fields, decimals and text-only sheets", () => {
    expect(sheetStats('Name,"Price, USD",Qty\n"Tea, green",1.5,2\nCoffee,2.25,3')).toBe("Price, USD: count 2, sum 3.75, min 1.5, max 2.25, mean 1.88\nQty: count 2, sum 5, min 2, max 3, mean 2.5");
    expect(sheetStats("a,b\nx,y")).toBe("");
  });
});

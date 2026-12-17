// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildPassages } from "./passages";

describe("buildPassages", () => {
  it("finds cited evidence after a long introduction and rejects unsupported questions", () => {
    const index = buildPassages("Introduction. ".repeat(2300) + "\n# Travel\nThe mileage reimbursement is 42 cents.\n# Meals\nLunch limit: $20.", "file");
    expect(index.answer("What is the mileage reimbursement?")).toMatch(/42 cents.*\nTravel · line 3/);
    expect(index.answer("What is the lunch limit?")).toMatch(/\$20.*\nMeals · line 5/);
    expect(index.answer("What is the lunch venue?")).toMatch(/couldn’t verify/);
    const book = buildPassages("[Page 1]\nTitle\n[Page 2]\nApproval date: June 7", "file");
    expect(book.answer("Approval date?")).toMatch(/June 7.*\n\[Page 2\]/);
  });
  it("OCR answers quote the matching snip line and flag missing details", () => {
    const image = buildPassages("Build report\nStatus: Complete\nDuration: 42 seconds", "snip");
    expect(image.answer("What is the duration?")).toBe("“Duration: 42 seconds”\nScreenshot · line 3");
    expect(image.answer("What is the build cost?")).toMatch(/couldn’t verify/);
    expect(image.count).toBe(3);
  });
});

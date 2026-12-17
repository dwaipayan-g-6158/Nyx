import { describe, expect, it } from "vitest";
import { highlight, LANGUAGES } from "./highlight";

describe("highlight", () => {
  it("registers exactly the 14 grammars, never the common set", () => {
    expect([...LANGUAGES].sort()).toEqual(
      ["bash", "csharp", "css", "diff", "java", "javascript", "json", "markdown", "powershell", "python", "sql", "typescript", "xml", "yaml"],
    );
  });

  it("highlights a known language and its alias", () => {
    const tree = highlight("ts", "const a: number = 1;");
    expect(tree?.type).toBe("root");
    expect(JSON.stringify(tree)).toContain("hljs-keyword");
    expect(highlight("ps1", "Get-ChildItem")).not.toBeNull();
  });

  it("returns null for an unknown or missing language", () => {
    expect(highlight("cobol", "MOVE A TO B")).toBeNull();
    expect(highlight("", "x")).toBeNull();
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { clearMatches, collectMatches, paintMatches } from "./find";

function page(html: string) {
  document.body.innerHTML = html;
  return document.body;
}
const texts = (ranges: Range[]) => ranges.map((r) => r.toString());

afterEach(() => {
  clearMatches();
  delete (globalThis as Record<string, unknown>).Highlight;
  delete (globalThis as { CSS?: unknown }).CSS;
  document.body.innerHTML = "";
});

describe("collectMatches", () => {
  it("finds every case-insensitive match inside the message texts and nowhere else", () => {
    const root = page(
      '<div data-find>Tea or tea? TEA!</div><button>Tea</button><div data-find><p>No match here</p><p>one more tea</p></div>',
    );
    expect(texts(collectMatches(root, "tea"))).toEqual(["Tea", "tea", "TEA", "tea"]);
  });

  it("matches across inline formatting, but never across paragraphs or list items", () => {
    const root = page('<div data-find><p>a <strong>bold</strong> text</p><p>ends with ab</p><p>cd starts</p><ul><li>x</li><li>y</li></ul></div>');
    expect(texts(collectMatches(root, "bold text"))).toEqual(["bold text"]);
    expect(collectMatches(root, "abcd")).toEqual([]);
    expect(collectMatches(root, "xy")).toEqual([]);
  });

  it("matches inside highlighted code even when the match spans its token spans", () => {
    const root = page('<div data-find><pre><code><span class="k">const</span> <span class="n">answer</span> = 42</code></pre></div>');
    expect(texts(collectMatches(root, "const answer"))).toEqual(["const answer"]);
  });

  it("returns non-overlapping matches in document order", () => {
    const root = page("<div data-find>aaaa</div>");
    expect(texts(collectMatches(root, "aa"))).toEqual(["aa", "aa"]);
  });

  it("an empty or blank query matches nothing", () => {
    const root = page("<div data-find>some text</div>");
    expect(collectMatches(root, "")).toEqual([]);
    expect(collectMatches(root, "   ")).toEqual([]);
  });

  it("keeps the exact text the owner typed, spaces included", () => {
    const root = page("<div data-find>one two  three</div>");
    expect(texts(collectMatches(root, "two  t"))).toEqual(["two  t"]);
    expect(collectMatches(root, "two t")).toEqual([]);
  });
});

describe("paintMatches", () => {
  function stubHighlights() {
    const registry = new Map<string, { ranges: Range[]; priority: number }>();
    class FakeHighlight {
      ranges: Range[];
      priority = 0;
      constructor(...ranges: Range[]) { this.ranges = ranges; }
    }
    (globalThis as Record<string, unknown>).Highlight = FakeHighlight;
    (globalThis as { CSS?: unknown }).CSS = { highlights: registry };
    return registry;
  }

  it("paints all matches and the current one on top, and clears both", () => {
    const registry = stubHighlights();
    const root = page("<div data-find>tea tea tea</div>");
    const ranges = collectMatches(root, "tea");
    paintMatches(ranges, 1);
    expect(registry.get("nyx-find")?.ranges).toEqual(ranges);
    expect(registry.get("nyx-find-current")?.ranges).toEqual([ranges[1]]);
    expect(registry.get("nyx-find-current")!.priority).toBeGreaterThan(registry.get("nyx-find")!.priority);
    clearMatches();
    expect(registry.size).toBe(0);
  });

  it("does nothing where the browser has no highlight API", () => {
    const root = page("<div data-find>tea</div>");
    expect(() => paintMatches(collectMatches(root, "tea"), 0)).not.toThrow();
    expect(() => clearMatches()).not.toThrow();
  });
});

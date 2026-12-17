// Find in the open conversation. Matches are DOM Ranges over the text the owner sees (inside the
// elements marked data-find), painted with the CSS Custom Highlight API, so React's own DOM is
// never edited and a streaming reply cannot fight the highlights. Without that API (an old
// browser) the count and the stepping still work; only the colour is missing.

const BLOCK = "p,li,pre,td,th,h1,h2,h3,h4,h5,h6,blockquote,div";
const ALL = "nyx-find";
const CURRENT = "nyx-find-current";

type Span = { node: Text; start: number };

function place(spans: Span[], offset: number, end: boolean): [Text, number] {
  // The last span that starts before the offset (end) or at or before it (start).
  let hit = spans[0];
  for (const span of spans) {
    if (end ? span.start < offset : span.start <= offset) hit = span;
    else break;
  }
  return [hit.node, offset - hit.start];
}

/** Every match of query in the message texts under root, in document order. Never spans two blocks. */
export function collectMatches(root: ParentNode, query: string): Range[] {
  if (!query.trim()) return [];
  const ranges: Range[] = [];
  const doc = (root as Node).ownerDocument ?? document;
  for (const scope of root.querySelectorAll("[data-find]")) {
    const walker = doc.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    const spans: Span[] = [];
    let text = "";
    let lastBlock: Element | null = null;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const node = n as Text;
      const block = node.parentElement?.closest(BLOCK) ?? null;
      if (spans.length && block !== lastBlock) text += "\n";
      lastBlock = block;
      spans.push({ node, start: text.length });
      text += node.data;
    }
    if (!spans.length) continue;
    // Lower-casing can change a string's length for a few letters; then compare as typed.
    const lower = text.toLowerCase();
    const folded = lower.length === text.length;
    const hay = folded ? lower : text;
    const needle = folded ? query.toLowerCase() : query;
    for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) {
      const range = doc.createRange();
      const [startNode, startOffset] = place(spans, at, false);
      const [endNode, endOffset] = place(spans, at + needle.length, true);
      range.setStart(startNode, startOffset);
      range.setEnd(endNode, endOffset);
      ranges.push(range);
    }
  }
  return ranges;
}

type HighlightCtor = new (...ranges: Range[]) => { priority: number };
function api() {
  const registry = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
  const Highlight = (globalThis as { Highlight?: HighlightCtor }).Highlight;
  return registry && Highlight ? { registry, Highlight } : null;
}

export function clearMatches() {
  const found = api();
  if (!found) return;
  found.registry.delete(ALL);
  found.registry.delete(CURRENT);
}

/** Paints every match, and the current one over them. */
export function paintMatches(ranges: Range[], current: number) {
  const found = api();
  if (!found) return;
  if (!ranges.length) { clearMatches(); return; }
  found.registry.set(ALL, new found.Highlight(...ranges));
  const top = new found.Highlight(ranges[Math.min(Math.max(current, 0), ranges.length - 1)]);
  top.priority = 1;
  found.registry.set(CURRENT, top);
}

/** Brings a match to the middle of the thread. */
export function scrollToMatch(range: Range) {
  const el = range.startContainer.parentElement;
  if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "center" });
}

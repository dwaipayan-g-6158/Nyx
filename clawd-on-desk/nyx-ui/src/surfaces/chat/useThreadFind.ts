// Find-in-chat state: the query, the current match and the count over the thread in root. The
// matches are recomputed whenever the thread changes (version), so a streaming reply keeps its
// highlights; the thread scrolls only when the owner types or steps, never on its own.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { clearMatches, collectMatches, paintMatches, scrollToMatch } from "./find";

export function useThreadFind(root: RefObject<HTMLElement | null>, active: boolean, version: unknown) {
  const [query, setQueryState] = useState("");
  const [index, setIndex] = useState(0);
  const [count, setCount] = useState(0);
  const jump = useRef(false);

  const setQuery = useCallback((q: string) => {
    setQueryState(q);
    setIndex(0);
    jump.current = true;
  }, []);
  const step = useCallback((delta: number) => {
    if (!count) return;
    jump.current = true;
    setIndex((i) => (Math.min(i, count - 1) + delta + count) % count);
  }, [count]);
  const reset = useCallback(() => {
    setQueryState("");
    setIndex(0);
  }, []);

  useLayoutEffect(() => {
    const el = root.current;
    if (!active || !el) {
      clearMatches();
      setCount(0);
      return;
    }
    const found = collectMatches(el, query);
    setCount(found.length);
    const at = found.length ? Math.min(index, found.length - 1) : 0;
    paintMatches(found, at);
    if (found.length && jump.current) {
      jump.current = false;
      scrollToMatch(found[at]);
    }
  }, [root, active, query, index, version]);

  useEffect(() => clearMatches, []);

  return { query, setQuery, index: count ? Math.min(index, count - 1) : 0, count, next: () => step(1), prev: () => step(-1), reset };
}

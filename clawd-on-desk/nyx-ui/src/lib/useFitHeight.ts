import { useCallback, useRef } from "react";
import type { NyxBridge } from "@/lib/bridge";

/** Keeps a frameless card window exactly as tall as its content, up to `max`. Put the returned ref on the content. */
export function useFitHeight(bridge: NyxBridge, width: number, max: number) {
  const observer = useRef<ResizeObserver | null>(null);
  return useCallback(
    (node: HTMLElement | null) => {
      observer.current?.disconnect();
      if (!node || typeof ResizeObserver === "undefined") return;
      const fit = () => {
        // offsetHeight ignores the entry motion; 2 px for the window's own border.
        const height = Math.min(max, node.offsetHeight + 2);
        if (height > 2) void bridge.app.setSize({ width, height }).catch(() => {});
      };
      observer.current = new ResizeObserver(fit);
      observer.current.observe(node);
    },
    [bridge, width, max],
  );
}

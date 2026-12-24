import { useRef, useState, type KeyboardEvent } from "react";
import type { MoreEntry } from "@/lib/bridge/radial";
import { cn } from "@/lib/utils";
import { DIAL_WEDGES, type DialWedge } from "./items";

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";

// A quarter disc per wedge: the outer corner is round, the inner one is cut by the well in the middle.
const CORNER: Record<DialWedge["corner"], string> = {
  tl: "left-0 top-0 items-start justify-start pl-[19px] pt-[19px] rounded-tl-full rounded-tr-md rounded-bl-md rounded-br-lg",
  tr: "right-0 top-0 items-start justify-end pr-[19px] pt-[19px] rounded-tr-full rounded-tl-md rounded-br-md rounded-bl-lg",
  br: "bottom-0 right-0 items-end justify-end pb-[19px] pr-[19px] rounded-br-full rounded-tr-md rounded-bl-md rounded-tl-lg",
  bl: "bottom-0 left-0 items-end justify-start pb-[19px] pl-[19px] rounded-bl-full rounded-tl-md rounded-br-md rounded-tr-lg",
};

/**
 * The system actions in the middle of the ring: Mini mode, Sleep, Hide and Quit. Small and quiet at rest, because the
 * six labelled tiles are the everyday actions. Each wedge is named for screen readers and as a tooltip, and the label
 * of the wedge under the pointer or the keyboard shows under the dial, so nothing depends on hovering to work.
 */
export function Dial({ more, confirming, onRun }: { more: MoreEntry[] | "unavailable" | null; confirming: boolean; onRun: (id: DialWedge["id"], entry: MoreEntry) => void }) {
  const [active, setActive] = useState(0);
  const [hot, setHot] = useState<number | null>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const entries = Array.isArray(more) ? more : [];
  const wedges = DIAL_WEDGES.map((wedge) => {
    const entry = entries.find((e) => e.id === wedge.id);
    return { ...wedge, entry, label: entry?.label ?? wedge.fallback, enabled: !!entry && entry.enabled };
  });

  function moveTo(index: number) {
    const next = (index + wedges.length) % wedges.length;
    setActive(next);
    refs.current[next]?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") moveTo(active + 1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") moveTo(active - 1);
    else if (event.key === "Home") moveTo(0);
    else if (event.key === "End") moveTo(wedges.length - 1);
    else return;
    event.preventDefault();
  }

  const caption = hot === null ? "" : wedges[hot].label;

  return (
    <>
      <div
        role="menu"
        aria-label="Nyx system actions"
        data-dial=""
        onKeyDown={onKeyDown}
        className="nyx-dial absolute left-1/2 top-1/2 size-[116px] -translate-x-1/2 -translate-y-1/2"
      >
        {wedges.map((wedge, index) => {
          const Icon = wedge.icon;
          const asking = wedge.id === "quit" && confirming;
          return (
            <button
              key={wedge.id}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="button"
              role="menuitem"
              aria-label={wedge.label}
              aria-disabled={wedge.enabled ? undefined : true}
              title={wedge.label}
              data-confirm={asking ? "" : undefined}
              tabIndex={index === active ? 0 : -1}
              onFocus={() => {
                setActive(index);
                setHot(index);
              }}
              onBlur={() => setHot((current) => (current === index ? null : current))}
              onMouseEnter={() => setHot(index)}
              onMouseLeave={() => setHot((current) => (current === index ? null : current))}
              onClick={() => wedge.enabled && wedge.entry && onRun(wedge.id, wedge.entry)}
              className={cn(
                "absolute flex size-[57px] transition-colors motion-reduce:transition-none",
                CORNER[wedge.corner],
                asking
                  ? "bg-destructive/15 text-destructive"
                  : wedge.enabled
                    ? cn("bg-foreground/5 text-muted-foreground hover:bg-foreground/10 hover:text-foreground focus-visible:bg-foreground/10 focus-visible:text-foreground", wedge.id === "quit" && "hover:bg-destructive/10 hover:text-destructive focus-visible:bg-destructive/10 focus-visible:text-destructive")
                    : "cursor-default bg-foreground/5 text-muted-foreground opacity-40",
                focusRing,
              )}
            >
              <Icon className="size-[18px]" aria-hidden />
            </button>
          );
        })}
        <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border bg-popover">
          <span className="size-2 rounded-full bg-[var(--nyx-primary-soft)] opacity-70" />
        </span>
      </div>
      {confirming ? (
        <p role="alert" className="absolute left-1/2 top-[calc(50%+66px)] -translate-x-1/2 whitespace-nowrap rounded-full border border-destructive/40 bg-popover px-2.5 py-0.5 text-[11px] font-medium text-destructive shadow-[0_4px_12px_-3px_rgba(0,0,0,0.3)]">
          Quit Nyx? Click again
        </p>
      ) : (
        <p
          aria-hidden
          data-dial-caption=""
          className={cn(
            "pointer-events-none absolute left-1/2 top-[calc(50%+66px)] -translate-x-1/2 whitespace-nowrap rounded-full border bg-popover px-2.5 py-0.5 text-[11px] text-foreground shadow-[0_4px_12px_-3px_rgba(0,0,0,0.3)] transition-opacity motion-reduce:transition-none",
            caption ? "opacity-100" : "opacity-0",
          )}
        >
          {caption}
        </p>
      )}
    </>
  );
}

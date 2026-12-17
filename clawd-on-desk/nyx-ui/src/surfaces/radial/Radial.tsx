import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, Ellipsis, LayoutList, Orbit, type LucideIcon } from "lucide-react";
import type { NyxBridge } from "@/lib/bridge";
import { createRadialApi, type MoreEntry } from "@/lib/bridge/radial";
import { invokeWithNext, type RunResult } from "@/lib/bridge/run";
import { cn } from "@/lib/utils";
import { itemPosition } from "./geometry";
import { moreIconFor, RADIAL_ITEMS } from "./items";
import "./radial.css";

type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void };
type Layout = "ring" | "list";
type Row = { key: string; label: string; enabled: boolean; checked?: boolean; icon?: LucideIcon; hint?: string; run: () => Promise<RunResult> };
type ListPart = { heading: string } | { row: Row; index: number };

const LAYOUT_KEY = "nyx.radial.layout";
const RING_RADIUS = 98;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

function defaultStorage(): Store {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem: () => {} };
  }
}

function readLayout(store: Store): Layout {
  try {
    return store.getItem(LAYOUT_KEY) === "list" ? "list" : "ring";
  } catch {
    return "ring";
  }
}

function saveLayout(store: Store, layout: Layout) {
  try {
    store.setItem(LAYOUT_KEY, layout);
  } catch {
    // Private mode or a full quota: the layout is a convenience.
  }
}

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";
const MENU_LABEL = "Nyx quick actions";

export default function Radial({ bridge, storage }: { bridge: NyxBridge; storage?: Store }) {
  const api = useMemo(() => createRadialApi(bridge), [bridge]);
  const store = useMemo(() => storage ?? defaultStorage(), [storage]);
  const [view, setView] = useState<Layout>(() => readLayout(store));
  const [more, setMore] = useState<MoreEntry[] | "unavailable" | null>(null);
  const [active, setActive] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const wanted = useRef<number | null>(0);
  const running = useRef(false);

  useEffect(() => {
    let alive = true;
    api
      .getMore()
      .then((entries) => alive && setMore(entries))
      .catch(() => alive && setMore("unavailable"));
    return () => {
      alive = false;
    };
  }, [api]);

  const itemRows: Row[] = useMemo(
    () => RADIAL_ITEMS.map((item) => ({ key: item.id, label: item.label, hint: item.hint, icon: item.icon, enabled: true, run: () => invokeWithNext(bridge, item.invoke) })),
    [bridge],
  );

  // The list: the six items, then the tray menu's entries. A group (Send to Display) is a heading over its options.
  const { rows, parts } = useMemo(() => {
    const out: Row[] = [...itemRows];
    const layout: ListPart[] = out.map((row, index) => ({ row, index }));
    if (view === "list" && Array.isArray(more) && more.length > 0) {
      layout.push({ heading: "More" });
      const add = (entry: MoreEntry) => {
        const row: Row = {
          key: entry.id,
          label: entry.label,
          enabled: entry.enabled,
          checked: entry.checked,
          icon: moreIconFor(entry.id),
          run: async () => {
            await api.run(entry.id);
            return {};
          },
        };
        out.push(row);
        layout.push({ row, index: out.length - 1 });
      };
      for (const entry of more) {
        if (entry.children && entry.children.length > 0) {
          layout.push({ heading: entry.label });
          entry.children.forEach(add);
        } else {
          add(entry);
        }
      }
    }
    return { rows: out, parts: layout };
  }, [itemRows, more, view, api]);

  const firstMore = itemRows.length;

  // Moves focus to the wanted row once it exists (the More entries arrive after the first paint).
  useEffect(() => {
    const target = wanted.current;
    if (target === null) return;
    if (target >= rows.length) {
      if (more === null) return;
      wanted.current = 0;
      setActive(0);
      refs.current[0]?.focus();
      return;
    }
    wanted.current = null;
    setActive(target);
    refs.current[target]?.focus();
  });

  function show(layout: Layout, persist: boolean, focus: number) {
    setView(layout);
    setMessage(null);
    setError(null);
    wanted.current = focus;
    if (persist) saveLayout(store, layout);
  }

  const toggleLayout = () => show(view === "ring" ? "list" : "ring", true, 0);

  function close() {
    void bridge.app.closeSurface().catch(() => {});
  }

  async function activate(row: Row) {
    if (!row.enabled || running.current) return;
    running.current = true;
    setMessage(null);
    setError(null);
    try {
      const result = await row.run();
      if (result.message) setMessage(result.message);
      else await bridge.app.closeSurface();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      running.current = false;
    }
  }

  function moveTo(index: number) {
    const next = (index + rows.length) % rows.length;
    setActive(next);
    refs.current[next]?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      // Handled here, so the shell does not also close the window.
      event.preventDefault();
      close();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "l" || event.key === "L") {
      event.preventDefault();
      toggleLayout();
      return;
    }
    const target = event.target as HTMLElement;
    if (!target.closest?.('[role^="menuitem"]')) return;
    const forward = view === "ring" ? ["ArrowRight", "ArrowDown"] : ["ArrowDown"];
    const back = view === "ring" ? ["ArrowLeft", "ArrowUp"] : ["ArrowUp"];
    if (forward.includes(event.key)) moveTo(active + 1);
    else if (back.includes(event.key)) moveTo(active - 1);
    else if (event.key === "Home") moveTo(0);
    else if (event.key === "End") moveTo(rows.length - 1);
    else return;
    event.preventDefault();
  }

  const notice = error ? (
    <p role="alert" onClick={() => setError(null)} className="rounded-lg border border-destructive/40 bg-popover px-3 py-2 text-xs text-destructive shadow-[0_4px_12px_-3px_rgba(0,0,0,0.3)]">
      {error}
    </p>
  ) : message ? (
    <p role="status" onClick={() => setMessage(null)} className="rounded-lg border bg-popover px-3 py-2 text-xs text-muted-foreground shadow-[0_4px_12px_-3px_rgba(0,0,0,0.3)]">
      {message}
    </p>
  ) : null;

  if (view === "list") {
    return (
      <div className="h-screen p-4" onKeyDown={onKeyDown}>
        {/* Small shadow on purpose: the window is transparent and ends 16px past the panel. */}
        <div className="flex h-full flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-[0_4px_12px_-3px_rgba(0,0,0,0.3)]">
          <div className="flex h-11 shrink-0 items-center justify-between border-b pl-4 pr-2">
            <span className="text-sm font-medium">Quick actions</span>
            <button
              type="button"
              aria-label="Ring view"
              title="Ring view (L)"
              onClick={toggleLayout}
              className={cn("grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground motion-reduce:transition-none", focusRing)}
            >
              <Orbit className="size-4" aria-hidden />
            </button>
          </div>
          <div role="menu" aria-label={MENU_LABEL} className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {parts.map((part) =>
              "heading" in part ? (
                <div key={"h-" + part.heading} role="presentation" className="px-2.5 pb-1 pt-2.5 text-xs font-medium text-muted-foreground">
                  {part.heading}
                </div>
              ) : (
                <ListRow
                  key={part.row.key}
                  row={part.row}
                  tabIndex={part.index === active ? 0 : -1}
                  setRef={(el) => (refs.current[part.index] = el)}
                  onActivate={() => void activate(part.row)}
                  onFocus={() => setActive(part.index)}
                />
              ),
            )}
            {more === "unavailable" && <p className="px-2.5 py-2 text-xs text-muted-foreground">More actions are not available right now.</p>}
          </div>
          {notice && <div className="shrink-0 p-2">{notice}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden" onKeyDown={onKeyDown}>
      <div aria-hidden className="absolute left-1/2 top-1/2 size-[312px] -translate-x-1/2 -translate-y-1/2 rounded-full border bg-popover shadow-[0_4px_12px_-3px_rgba(0,0,0,0.3)]" />
      <div role="menu" aria-label={MENU_LABEL} data-dimmed={notice ? "" : undefined} className="absolute inset-0 transition-opacity data-[dimmed]:opacity-30 motion-reduce:transition-none">
        {RADIAL_ITEMS.map((item, index) => {
          const { x, y } = itemPosition(index, RADIAL_ITEMS.length, RING_RADIUS);
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="button"
              role="menuitem"
              title={item.hint}
              tabIndex={index === active ? 0 : -1}
              onFocus={() => setActive(index)}
              onClick={() => void activate(itemRows[index])}
              style={{ left: "calc(50% + " + x + "px)", top: "calc(50% + " + y + "px)" }}
              className={cn(
                "absolute flex size-[70px] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1 rounded-2xl text-[11px] font-medium text-foreground transition-colors hover:bg-primary/10 focus-visible:bg-primary/10 motion-reduce:transition-none",
                focusRing,
              )}
            >
              <span className="grid size-9 place-items-center rounded-full bg-foreground/5 text-[var(--nyx-primary-soft)]">
                <Icon className="size-[18px]" aria-hidden />
              </span>
              {item.label}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-label="More"
        title="More"
        onClick={() => show("list", false, firstMore)}
        className={cn(
          "absolute left-1/2 top-1/2 grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border bg-background text-muted-foreground shadow-sm transition-colors hover:bg-primary/10 hover:text-foreground motion-reduce:transition-none",
          focusRing,
        )}
      >
        <Ellipsis className="size-5" aria-hidden />
      </button>
      <button
        type="button"
        aria-label="List view"
        title="List view (L)"
        onClick={toggleLayout}
        className={cn(
          "absolute right-2 top-2 grid size-8 place-items-center rounded-full border bg-popover text-muted-foreground shadow-[0_4px_12px_-3px_rgba(0,0,0,0.3)] transition-colors hover:text-foreground motion-reduce:transition-none",
          focusRing,
        )}
      >
        <LayoutList className="size-4" aria-hidden />
      </button>
      {notice && <div className="absolute inset-x-4 bottom-4">{notice}</div>}
    </div>
  );
}

function ListRow({ row, tabIndex, setRef, onActivate, onFocus }: { row: Row; tabIndex: number; setRef: (el: HTMLButtonElement | null) => void; onActivate: () => void; onFocus: () => void }) {
  const Icon = row.icon;
  const checkable = row.checked !== undefined;
  return (
    <button
      ref={setRef}
      type="button"
      role={checkable ? "menuitemcheckbox" : "menuitem"}
      aria-checked={checkable ? row.checked : undefined}
      aria-disabled={row.enabled ? undefined : true}
      title={row.hint}
      tabIndex={tabIndex}
      onFocus={onFocus}
      onClick={onActivate}
      className={cn(
        "flex w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-primary/10 focus-visible:bg-primary/10 motion-reduce:transition-none",
        row.enabled ? "" : "cursor-default opacity-50 hover:bg-transparent",
        focusRing,
      )}
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-md bg-foreground/5 text-[var(--nyx-primary-soft)]">{Icon ? <Icon className="size-4" aria-hidden /> : null}</span>
      <span className="min-w-0 flex-1 truncate">{row.label}</span>
      {row.checked ? <Check className="size-4 shrink-0 text-[var(--nyx-primary-soft)]" aria-hidden /> : null}
    </button>
  );
}

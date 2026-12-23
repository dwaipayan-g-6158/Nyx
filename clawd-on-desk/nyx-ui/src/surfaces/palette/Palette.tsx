import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { CornerDownLeft, LoaderCircle, MessageSquare } from "lucide-react";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import type { NyxBridge } from "@/lib/bridge";
import { createPaletteApi } from "@/lib/bridge/palette";
import { invokeWithNext } from "@/lib/bridge/run";
import { cn } from "@/lib/utils";
import "./palette.css";
import { filterAction } from "./filter";
import { iconFor } from "./icons";
import { loadRecents, pushRecent, saveRecents } from "./recents";
import { allActions } from "./registry";
import type { PaletteAction } from "./types";

type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void };

function defaultStorage(): Store {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem: () => {} };
  }
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));
const PLACEHOLDER = "Ask Nyx or search actions\u2026";

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border bg-secondary px-1 font-sans text-[11px] text-muted-foreground">{children}</kbd>;
}

function Hint({ keys, label }: { keys: React.ReactNode; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Kbd>{keys}</Kbd>
      <span>{label}</span>
    </span>
  );
}

function Row({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <>
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-foreground/5 text-muted-foreground transition-colors group-data-[selected=true]/item:bg-primary/15 group-data-[selected=true]/item:text-[var(--nyx-primary-soft)]">
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm">{children}</span>
      <span className="hidden text-muted-foreground group-data-[selected=true]/item:inline-flex">
        <CornerDownLeft className="size-3.5" aria-hidden />
      </span>
    </>
  );
}

const itemClass = "group/item gap-3 rounded-lg px-2.5 py-2 data-[selected=true]:bg-foreground/[0.07]";

export default function Palette({ bridge, actions = allActions, storage }: { bridge: NyxBridge; actions?: PaletteAction[]; storage?: Store }) {
  const api = useMemo(() => createPaletteApi(bridge), [bridge]);
  const store = useMemo(() => storage ?? defaultStorage(), [storage]);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<PaletteAction | null>(null);
  const [line, setLine] = useState("");
  const [recents, setRecents] = useState<string[]>(() => loadRecents(store));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const lineRef = useRef<HTMLInputElement>(null);
  const running = useRef(false);

  // A kept-alive window is shown again, not remounted: start from a clean list and take focus.
  const reset = useCallback(() => {
    setQuery("");
    setActive(null);
    setLine("");
    setMessage(null);
    setError(null);
    setTimeout(() => searchRef.current?.focus(), 0);
  }, []);

  useEffect(() => {
    const ready = () => void api.ready().catch(() => {});
    ready();
    return api.onShown(() => {
      reset();
      ready();
    });
  }, [api, reset]);

  useEffect(() => {
    if (active) lineRef.current?.focus();
  }, [active]);

  const byId = useMemo(() => new Map(actions.map((action) => [action.id, action])), [actions]);
  const recentActions = useMemo(() => recents.map((id) => byId.get(id)).filter((action): action is PaletteAction => !!action), [recents, byId]);
  const showRecents = query.trim() === "" && recentActions.length > 0;
  const listed = showRecents ? actions.filter((action) => !recentActions.includes(action)) : actions;
  const sections = useMemo(() => {
    const out = new Map<string, PaletteAction[]>();
    for (const action of listed) out.set(action.section, [...(out.get(action.section) ?? []), action]);
    return [...out.entries()];
  }, [listed]);

  const trimmed = query.trim();
  const noMatch = trimmed !== "" && !actions.some((action) => filterAction(action.id, trimmed, [action.title, ...action.keywords]) > 0);

  // Runs one thing and, unless the host said something the owner must read, closes the palette.
  async function execute(job: () => Promise<{ message?: string }>, after?: () => void, onMessage?: () => void) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const result = await job();
      if (result.message) {
        onMessage?.();
        setMessage(result.message);
        return;
      }
      after?.();
      await api.hide();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      running.current = false;
      setBusy(false);
      lineRef.current?.focus();
    }
  }

  function remember(action: PaletteAction) {
    const next = pushRecent(recents, action.id);
    setRecents(next);
    saveRecents(store, next);
  }

  function choose(action: PaletteAction) {
    if (action.input) {
      setActive(action);
      setLine("");
      setMessage(null);
      setError(null);
      return;
    }
    void execute(() => invokeWithNext(bridge, action.invoke), () => remember(action));
  }

  function submitLine() {
    const text = line.trim();
    if (!active || !text) return;
    // A message means the host did something but wants the owner to read it: leave input mode, so the same line is not sent twice.
    void execute(() => invokeWithNext(bridge, active.invoke, text), () => remember(active), backToList);
  }

  function ask() {
    void execute(() => invokeWithNext(bridge, { domain: "chat", method: "ask", payload: { source: "palette" } }, trimmed));
  }

  function backToList() {
    setActive(null);
    setLine("");
    setTimeout(() => searchRef.current?.focus(), 0);
  }

  function leaveInput() {
    backToList();
    setMessage(null);
    setError(null);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    // Handled here, so the window does not also close itself (and a kept-alive palette is hidden, not destroyed).
    event.preventDefault();
    if (active) leaveInput();
    else void api.hide();
  }

  return (
    <div className="h-screen p-4" onKeyDown={onKeyDown}>
      {/* The shadow is small on purpose: the window is transparent and ends 16px past the panel, so a bigger one is cut off. */}
      <div className="flex h-full flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-[0_4px_12px_-3px_rgba(0,0,0,0.3)]">
        {active ? (
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              submitLine();
            }}
          >
            <div className="flex h-14 shrink-0 items-center gap-3 border-b px-4">
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-secondary px-2 py-1 text-xs font-medium text-[var(--nyx-primary-soft)]">
                {(() => {
                  const Icon = iconFor(active.id);
                  return <Icon className="size-3.5" aria-hidden />;
                })()}
                {active.title}
              </span>
              <input
                ref={lineRef}
                aria-label={active.input?.placeholder}
                placeholder={active.input?.placeholder}
                value={line}
                readOnly={busy}
                onChange={(event) => setLine(event.target.value)}
                className="h-10 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
              />
            </div>
            <div className="flex flex-1 flex-col items-center justify-center gap-1 px-8 text-center text-sm text-muted-foreground">
              {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : null}
              <p>Type, then press Enter.</p>
            </div>
          </form>
        ) : (
          <Command loop filter={filterAction} aria-busy={busy} className="min-h-0 flex-1 rounded-none bg-transparent **:data-[slot=command-input-wrapper]:h-14 **:data-[slot=command-input-wrapper]:gap-3 **:data-[slot=command-input-wrapper]:px-4">
            <CommandInput ref={searchRef} autoFocus value={query} onValueChange={setQuery} placeholder={PLACEHOLDER} className="h-12 text-[15px]" />
            <CommandList className="max-h-none min-h-0 flex-1 px-2 py-2">
              {actions.length === 0 && <p className="px-3 py-8 text-center text-sm text-muted-foreground">No actions yet</p>}
              {showRecents && (
                <CommandGroup heading="Recent" className="p-0 pb-1 **:[[cmdk-group-heading]]:px-2.5 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:font-medium">
                  {recentActions.map((action) => (
                    <CommandItem key={action.id} value={action.id} keywords={[action.title, ...action.keywords]} onSelect={() => choose(action)} className={itemClass}>
                      <Row icon={iconFor(action.id)}>{action.title}</Row>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {sections.map(([section, group]) => (
                <CommandGroup key={section} heading={section} className="p-0 pb-1 **:[[cmdk-group-heading]]:px-2.5 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:font-medium">
                  {group.map((action) => (
                    <CommandItem key={action.id} value={action.id} keywords={[action.title, ...action.keywords]} onSelect={() => choose(action)} className={itemClass}>
                      <Row icon={iconFor(action.id)}>{action.title}</Row>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
              {noMatch && (
                <CommandItem forceMount value={"ask nyx " + trimmed} onSelect={ask} className={itemClass}>
                  <Row icon={MessageSquare}>
                    Ask Nyx: <span className="text-muted-foreground">{trimmed}</span>
                  </Row>
                </CommandItem>
              )}
            </CommandList>
          </Command>
        )}

        {error && (
          <p role="alert" className="mx-3 mb-2 shrink-0 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="mx-3 mb-2 shrink-0 rounded-md bg-foreground/5 px-3 py-2 text-sm text-muted-foreground">
            {message}
          </p>
        )}

        <div className={cn("flex h-10 shrink-0 items-center gap-4 border-t px-4 text-xs text-muted-foreground")}>
          {active ? (
            <>
              <Hint keys={<CornerDownLeft className="size-3" aria-hidden />} label="Run" />
              <Hint keys="Esc" label="Back" />
            </>
          ) : (
            <>
              <Hint keys={"\u2191\u2193"} label="Navigate" />
              <Hint keys={<CornerDownLeft className="size-3" aria-hidden />} label="Select" />
              <Hint keys="Esc" label="Close" />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

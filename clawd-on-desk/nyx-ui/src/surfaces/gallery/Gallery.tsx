import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Download,
  Eye,
  Info,
  LoaderCircle,
  PawPrint,
  Search,
  WifiOff,
  X,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { NyxBridge } from "@/lib/bridge";
import {
  galleryInstall,
  galleryList,
  galleryPreview,
  type GalleryPage,
  type GalleryPet,
} from "@/lib/bridge/pets";
import { cn } from "@/lib/utils";
import "./gallery.css";

const PAGE_SIZE = 30;
const SEARCH_DELAY_MS = 250;
// A v1 atlas has nine 192x208 rows, a v2 atlas eleven; the first cell of row 0 is the idle frame.
const ATLAS_COLUMNS = 8;

type Notice = { kind: "ok" | "error" | "info"; text: string };
// rowOnly: the data URL holds the idle row alone (cropped in cropIdleRow), not the whole atlas.
type PreviewState = { status: "loading" } | { status: "ready"; dataUrl: string; rowOnly?: boolean } | { status: "error" };
// Thumbnails load by themselves as a page opens, this many at a time.
const PREVIEW_CONCURRENCY = 3;
type InstallState = "pending" | "done" | "error";

const NOTICE_STYLE: Record<Notice["kind"], { icon: LucideIcon; className: string }> = {
  ok: { icon: CircleCheck, className: "text-[var(--nyx-ok)]" },
  error: { icon: CircleAlert, className: "text-destructive" },
  info: { icon: Info, className: "text-muted-foreground" },
};

// Quiet tints from the Nyx palette so the placeholder tiles are not all one colour.
const TILE_TINTS = [
  "bg-primary/15 text-[var(--nyx-primary-soft)]",
  "bg-[var(--nyx-ai)]/15 text-[var(--nyx-ai)]",
  "bg-[var(--nyx-ok)]/15 text-[var(--nyx-ok)]",
];

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function tintFor(slug: string): string {
  let sum = 0;
  for (const ch of slug) sum += ch.charCodeAt(0);
  return TILE_TINTS[sum % TILE_TINTS.length];
}

// Keeps only row 0 (the idle animation) of an atlas, so a page of thumbnails holds 30 strips
// instead of 30 whole decoded sheets. Null when the browser cannot decode or draw it.
async function cropIdleRow(dataUrl: string, atlasVersion: 1 | 2): Promise<string | null> {
  try {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const rows = atlasVersion === 2 ? 11 : 9;
    const width = img.naturalWidth;
    const height = Math.round(img.naturalHeight / rows);
    if (!width || !height) return null;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height, 0, 0, width, height);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

function PreviewTile({ pet, state, onPreview }: { pet: GalleryPet; state: PreviewState | undefined; onPreview: () => void }) {
  const tile = "relative aspect-[192/208] w-16 shrink-0 overflow-hidden rounded-lg";
  if (state?.status === "ready") {
    return (
      <div role="img" aria-label={`Preview of ${pet.displayName}`} className={cn(tile, "bg-secondary")}>
        <img
          src={state.dataUrl}
          alt=""
          draggable={false}
          className="gallery-sprite absolute top-0 left-0 max-w-none"
          style={{ width: `${ATLAS_COLUMNS * 100}%`, height: state.rowOnly ? "100%" : `${(pet.atlasVersion === 2 ? 11 : 9) * 100}%` }}
        />
      </div>
    );
  }
  if (!pet.spritesheetUrl) {
    // The host drops off-host URLs, so some entries have nothing to preview.
    return (
      <div aria-hidden="true" className={cn(tile, "grid place-items-center text-xl font-semibold", tintFor(pet.slug))}>
        {pet.displayName.trim().charAt(0).toUpperCase() || "?"}
      </div>
    );
  }
  const loading = state?.status === "loading";
  return (
    <button
      type="button"
      aria-label={`Preview ${pet.displayName}`}
      aria-busy={loading}
      disabled={loading}
      onClick={onPreview}
      className={cn(
        tile,
        "group grid place-items-center text-xl font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        tintFor(pet.slug),
      )}
    >
      {loading ? (
        <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
      ) : (
        <span aria-hidden="true">{pet.displayName.trim().charAt(0).toUpperCase() || "?"}</span>
      )}
      {loading ? null : (
        <span className="absolute inset-0 grid place-items-center bg-background/75 text-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <Eye className="size-5" aria-hidden="true" />
        </span>
      )}
    </button>
  );
}

function InstallButton({
  pet,
  state,
  locked,
  onInstall,
}: {
  pet: GalleryPet;
  state: InstallState | undefined;
  locked: boolean;
  onInstall: () => void;
}) {
  if (state === "pending") {
    return (
      <Button variant="outline" size="sm" disabled aria-label={`Installing ${pet.displayName}`}>
        <LoaderCircle className="animate-spin" />
        Installing
      </Button>
    );
  }
  if (state === "done") {
    return (
      <Button variant="ghost" size="sm" disabled aria-label={`${pet.displayName} is installed`} className="text-[var(--nyx-ok)] disabled:opacity-100">
        <Check />
        Installed
      </Button>
    );
  }
  const retry = state === "error";
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={locked}
      aria-label={retry ? `Try again to install ${pet.displayName}` : `Install ${pet.displayName}`}
      onClick={onInstall}
    >
      {retry ? null : <Download />}
      {retry ? "Try again" : "Install"}
    </Button>
  );
}

function PetRow({
  pet,
  preview,
  install,
  locked,
  onPreview,
  onInstall,
}: {
  pet: GalleryPet;
  preview: PreviewState | undefined;
  install: InstallState | undefined;
  locked: boolean;
  onPreview: () => void;
  onInstall: () => void;
}) {
  const meta = [pet.submittedBy ? `by ${pet.submittedBy}` : "", pet.kind].filter(Boolean).join(" \u00b7 ");
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card p-3 text-card-foreground shadow-xs">
      <PreviewTile pet={pet} state={preview} onPreview={onPreview} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <h3 className="truncate text-sm font-semibold" title={pet.displayName}>
            {pet.displayName}
          </h3>
          {pet.atlasVersion === 2 ? (
            <Badge variant="outline" className="px-1.5 py-0 text-[11px] text-[var(--nyx-primary-soft)]" title="Extended 8x11 animation atlas">
              v2
            </Badge>
          ) : null}
        </div>
        {meta ? (
          <p className="truncate text-xs text-muted-foreground" title={meta}>
            {meta}
          </p>
        ) : null}
      </div>
      <InstallButton pet={pet} state={install} locked={locked} onInstall={onInstall} />
    </li>
  );
}

function CenterMessage({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-8 pb-10 text-center">
      <div className="mb-4 grid size-14 place-items-center rounded-full bg-primary/15 text-[var(--nyx-primary-soft)]">
        <Icon className="size-7" aria-hidden="true" />
      </div>
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </div>
  );
}

export default function Gallery({ bridge }: { bridge: NyxBridge }) {
  const [page, setPage] = useState<GalleryPage | null>(null);
  const [applied, setApplied] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previews, setPreviews] = useState<Record<string, PreviewState>>({});
  const [installs, setInstalls] = useState<Record<string, InstallState>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const requestId = useRef(0);
  // Bumped whenever a new page replaces the old one, so a preview that was still loading is dropped.
  const pageEpoch = useRef(0);
  const hasPage = useRef(false);
  const searchTimer = useRef<number | undefined>(undefined);
  const searchBox = useRef<HTMLInputElement>(null);

  useEffect(() => () => window.clearTimeout(searchTimer.current), []);

  const load = useCallback(
    async (next: { query: string; offset: number }) => {
      const id = ++requestId.current;
      setLoading(true);
      setLoadError(null);
      try {
        const result = await galleryList(bridge, {
          ...(next.query ? { query: next.query } : {}),
          offset: next.offset,
          limit: PAGE_SIZE,
        });
        if (!result || !Array.isArray(result.pets)) throw new Error("The gallery answered in an unexpected format");
        if (id !== requestId.current) return;
        hasPage.current = true;
        pageEpoch.current += 1;
        // A preview holds a whole decoded atlas; keep them only for the page on screen.
        setPreviews({});
        setPage(result);
        setApplied(next.query);
        setNotice(null);
      } catch (err) {
        if (id !== requestId.current) return;
        if (hasPage.current) setNotice({ kind: "error", text: `Could not load that page: ${messageOf(err)}` });
        else setLoadError(messageOf(err));
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [bridge],
  );

  function search(value: string) {
    window.clearTimeout(searchTimer.current);
    void load({ query: value.trim(), offset: 0 });
  }

  function onSearchChange(value: string) {
    setQuery(value);
    window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => search(value), SEARCH_DELAY_MS);
  }

  function clearSearch() {
    setQuery("");
    search("");
  }

  // quiet: an automatic thumbnail load; a failure leaves the tile clickable instead of a notice.
  async function preview(pet: GalleryPet, quiet = false) {
    const epoch = pageEpoch.current;
    setPreviews((state) => ({ ...state, [pet.slug]: { status: "loading" } }));
    try {
      const { dataUrl } = await galleryPreview(bridge, pet.slug);
      if (typeof dataUrl !== "string" || !dataUrl) throw new Error("The preview was empty");
      if (epoch !== pageEpoch.current) return;
      const row = await cropIdleRow(dataUrl, pet.atlasVersion);
      if (epoch !== pageEpoch.current) return;
      const ready: PreviewState = row ? { status: "ready", dataUrl: row, rowOnly: true } : { status: "ready", dataUrl };
      setPreviews((state) => ({ ...state, [pet.slug]: ready }));
    } catch (err) {
      if (epoch !== pageEpoch.current) return;
      setPreviews((state) => ({ ...state, [pet.slug]: { status: "error" } }));
      if (!quiet) setNotice({ kind: "error", text: `Could not load the preview of ${pet.displayName}: ${messageOf(err)}` });
    }
  }

  // Every page fetches its thumbnails on its own, a few at a time, so the owner sees the pets
  // without clicking each one. A new page stops the queue of the old one.
  const previewRef = useRef(preview);
  previewRef.current = preview;
  useEffect(() => {
    if (!page) return;
    const epoch = pageEpoch.current;
    const queue = page.pets.filter((pet) => pet.spritesheetUrl);
    let next = 0;
    const worker = async () => {
      while (next < queue.length && epoch === pageEpoch.current) {
        const pet = queue[next++];
        await previewRef.current(pet, true);
      }
    };
    for (let i = 0; i < PREVIEW_CONCURRENCY; i++) void worker();
  }, [page]);

  async function install(pet: GalleryPet) {
    setInstalls((state) => ({ ...state, [pet.slug]: "pending" }));
    setNotice(null);
    const settle = (state: InstallState | null, next: Notice) => {
      setInstalls((current) => {
        const { [pet.slug]: _drop, ...rest } = current;
        return state ? { ...rest, [pet.slug]: state } : rest;
      });
      setNotice(next);
    };
    try {
      const result = await galleryInstall(bridge, pet.slug);
      if (result?.status === "ok") settle("done", { kind: "ok", text: `Installed and switched to ${pet.displayName}` });
      else if (result?.status === "cancel") settle(null, { kind: "info", text: "Install cancelled" });
      else settle("error", { kind: "error", text: `Could not install ${pet.displayName}: ${result?.message || "the install failed"}` });
    } catch (err) {
      settle("error", { kind: "error", text: `Could not install ${pet.displayName}: ${messageOf(err)}` });
    }
  }

  const locked = Object.values(installs).includes("pending");
  const noticeStyle = notice ? NOTICE_STYLE[notice.kind] : null;
  const first = page ? page.offset + 1 : 0;
  const last = page ? page.offset + page.pets.length : 0;

  let content: React.ReactNode;
  if (page && page.pets.length === 0) {
    content = (
      <CenterMessage icon={Search} title={applied ? `No pets match \u201c${applied}\u201d` : "No pets to show"}>
        <p className="mt-1.5 text-sm text-muted-foreground">Try another name or creator.</p>
      </CenterMessage>
    );
  } else if (page) {
    content = (
      <ul
        aria-busy={loading}
        className={cn(
          "grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3 px-6 pb-4 transition-opacity",
          loading && "opacity-60",
        )}
      >
        {page.pets.map((pet) => (
          <PetRow
            key={pet.slug}
            pet={pet}
            preview={previews[pet.slug]}
            install={installs[pet.slug]}
            locked={locked}
            onPreview={() => void preview(pet)}
            onInstall={() => void install(pet)}
          />
        ))}
      </ul>
    );
  } else if (loadError) {
    content = (
      <CenterMessage icon={WifiOff} title="Gallery unavailable offline">
        <p className="mt-1.5 max-w-sm text-sm break-words text-muted-foreground">{loadError}</p>
        <Button className="mt-5" variant="outline" onClick={() => void load({ query: "", offset: 0 })}>
          Try again
        </Button>
      </CenterMessage>
    );
  } else if (loading) {
    content = (
      <div role="status" aria-label="Loading the gallery" className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3 px-6 pb-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 rounded-xl border bg-card p-3">
            <Skeleton className="aspect-[192/208] w-16 rounded-lg" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-8 w-20" />
          </div>
        ))}
      </div>
    );
  } else {
    content = (
      <CenterMessage icon={PawPrint} title="Browse pets from petdex.dev">
        <p className="mt-1.5 max-w-xs text-sm text-muted-foreground">
          Nyx only contacts petdex.dev when you click Load gallery. Install a pet and Nyx switches to it right away.
        </p>
        <Button className="mt-5" onClick={() => void load({ query: "", offset: 0 })}>
          Load gallery
        </Button>
      </CenterMessage>
    );
  }

  return (
    <main className="flex h-screen min-h-0 flex-col">
      <header className="shrink-0 px-6 pt-5 pb-4">
        <h1 className="text-xl leading-7 font-semibold tracking-tight">Pet gallery</h1>
        <p className="text-sm text-muted-foreground">Community pets from petdex.dev</p>
        {page ? (
          <form
            role="search"
            className="relative mt-4"
            onSubmit={(event) => {
              event.preventDefault();
              search(query);
            }}
          >
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              ref={searchBox}
              type="search"
              aria-label="Search pets"
              placeholder="Search by name or creator"
              value={query}
              className="px-9 [&::-webkit-search-cancel-button]:appearance-none"
              onChange={(event) => onSearchChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Escape" || !query) return;
                // Clear the text first; a second Escape reaches the shell and closes the window.
                event.preventDefault();
                clearSearch();
              }}
            />
            {query ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2"
                onClick={() => {
                  clearSearch();
                  searchBox.current?.focus();
                }}
              >
                <X />
              </Button>
            ) : null}
          </form>
        ) : null}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">{content}</div>
      {page && (page.total > 0 || notice) ? (
        <footer className="flex shrink-0 items-center justify-between gap-4 border-t px-6 py-3">
          <div role="status" aria-live="polite" className="min-w-0 flex-1 text-xs leading-4">
            {notice && noticeStyle ? (
              <p className={cn("flex items-start gap-1.5", noticeStyle.className)}>
                <noticeStyle.icon className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                <span className="line-clamp-2 break-words" title={notice.text}>
                  {notice.text}
                </span>
              </p>
            ) : null}
          </div>
          {page.total > 0 ? (
            <nav aria-label="Pages" className="flex shrink-0 items-center gap-2">
              <span className="text-xs text-muted-foreground tabular-nums">
                {`${first}\u2013${last} of ${page.total}`}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={loading || page.offset === 0}
                onClick={() => void load({ query: applied, offset: Math.max(0, page.offset - PAGE_SIZE) })}
              >
                <ChevronLeft />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={loading || last >= page.total}
                onClick={() => void load({ query: applied, offset: page.offset + PAGE_SIZE })}
              >
                Next
                <ChevronRight />
              </Button>
            </nav>
          ) : null}
        </footer>
      ) : null}
    </main>
  );
}

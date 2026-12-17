import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignLeft,
  FileSpreadsheet,
  FileText,
  FileX,
  Image as ImageIcon,
  Languages,
  ListChecks,
  LoaderCircle,
  MessageCircleQuestion,
  PenLine,
  ScanText,
  ShieldAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { NyxBridge } from "@/lib/bridge";
import { getDrop, type DropFile, type DropKind } from "@/lib/bridge/pets";
import { cn } from "@/lib/utils";
import {
  TOO_LARGE_MESSAGE,
  actionLabel,
  formatSize,
  planDrop,
  skipReasonText,
  typeName,
  type DocAction,
} from "./actions";
import "./dropcard.css";

const KIND_ICON: Record<DropKind, LucideIcon> = {
  document: FileText,
  spreadsheet: FileSpreadsheet,
  image: ImageIcon,
  unsupported: FileX,
};

const ACTION_ICON: Record<DocAction, LucideIcon> = {
  summarize: AlignLeft,
  extract: ListChecks,
  ask: MessageCircleQuestion,
  risks: ShieldAlert,
  rewrite: PenLine,
  translate: Languages,
};

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function Header({
  icon: Icon,
  title,
  subtitle,
  onClose,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  onClose: () => void;
}) {
  return (
    <header className="flex items-start gap-3 p-4 pb-3">
      <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-[var(--nyx-primary-soft)]">
        <Icon className="size-5" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1 pt-0.5">
        <h1 className="truncate text-sm leading-5 font-semibold" title={title}>
          {title}
        </h1>
        {subtitle ? <p className="truncate text-xs leading-4 text-muted-foreground">{subtitle}</p> : null}
      </div>
      <Button variant="ghost" size="icon-xs" className="-mt-1 -mr-1.5" aria-label="Close" onClick={onClose}>
        <X />
      </Button>
    </header>
  );
}

export default function DropCard({ bridge }: { bridge: NyxBridge }) {
  const [files, setFiles] = useState<DropFile[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<DocAction | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const inflight = useRef(0);

  // getDrop hands the files over once, so a result is never thrown away: an empty
  // answer (a refocus with no new drop, or the second effect run in dev) keeps what is shown.
  const refresh = useCallback(async () => {
    inflight.current += 1;
    try {
      const next = await getDrop(bridge);
      if (next.length > 0) {
        setFiles(next);
        setLoadError(null);
        setLaunchError(null);
      }
    } catch (err) {
      setLoadError(messageOf(err));
    } finally {
      inflight.current -= 1;
      if (inflight.current === 0) setLoaded(true);
    }
  }, [bridge]);

  // A second drop while the card is open also arrives as the push pets:drop (the files themselves).
  useEffect(
    () =>
      bridge.on("pets", "drop", (data) => {
        if (!Array.isArray(data) || data.length === 0) return;
        setFiles(data as DropFile[]);
        setLoadError(null);
        setLaunchError(null);
        setLoaded(true);
      }),
    [bridge],
  );

  useEffect(() => {
    void refresh();
    // A second drop while the card is open refocuses its window.
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  const plan = useMemo(() => planDrop(files), [files]);
  const close = () => void bridge.app.closeSurface().catch(() => {});

  async function start(action: DocAction) {
    if (plan.status !== "ready" || busy) return;
    setBusy(action);
    setLaunchError(null);
    try {
      const answer = (await bridge.invoke("chat", "startWithDocument", {
        paths: plan.targets.map((file) => file.path),
        action,
      })) as { ok?: boolean; error?: string } | undefined;
      if (answer && answer.ok === false) {
        setLaunchError(answer.error || "Nyx could not open the chat.");
        setBusy(null);
        return;
      }
    } catch (err) {
      setLaunchError(messageOf(err));
      setBusy(null);
      return;
    }
    await bridge.app.closeSurface().catch(() => {});
    setBusy(null);
  }

  let card: React.ReactNode;
  if (plan.status === "ready") {
    const { primary, targets, actions, skipped } = plan;
    const total = targets.reduce((sum, file) => sum + file.sizeBytes, 0);
    const title = targets.map((file) => file.name).join(", ");
    const skippedText = `Skipped: ${skipped.map(({ file, reason }) => `${file.name} (${skipReasonText(reason)})`).join(", ")}`;
    const subtitle =
      targets.length === 1 ? `${typeName(primary)} \u00b7 ${formatSize(total)}` : `${targets.length} files \u00b7 ${formatSize(total)}`;
    card = (
      <>
        <Header icon={KIND_ICON[primary.kind]} title={title} subtitle={subtitle} onClose={close} />
        <div className="px-4 pb-4">
          <p className="mb-2 text-xs font-medium text-muted-foreground">What should Nyx do?</p>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Document actions">
            {actions.map((action, index) => {
              const Icon = action === "extract" && primary.kind === "image" ? ScanText : ACTION_ICON[action];
              return (
                <Button
                  key={action}
                  variant="outline"
                  size="sm"
                  disabled={busy !== null}
                  className={cn(
                    "justify-start px-2.5 [&_svg]:text-[var(--nyx-primary-soft)]",
                    actions.length % 2 === 1 && index === actions.length - 1 && "col-span-2",
                  )}
                  onClick={() => void start(action)}
                >
                  {busy === action ? <LoaderCircle className="animate-spin" /> : <Icon />}
                  {actionLabel(action, primary.kind)}
                </Button>
              );
            })}
          </div>
          {/* One slot, so the card never grows past the fixed 340x280 window. */}
          {busy ? (
            <p role="status" className="mt-3 truncate text-xs leading-4 text-muted-foreground">
              Reading {title}...
            </p>
          ) : launchError ? (
            <p role="alert" className="mt-3 line-clamp-2 text-xs leading-4 text-destructive" title={launchError}>
              {launchError}
            </p>
          ) : skipped.length > 0 ? (
            <p className="mt-3 line-clamp-2 text-xs leading-4 text-muted-foreground" title={skippedText}>
              {skippedText}
            </p>
          ) : null}
        </div>
      </>
    );
  } else if (plan.status === "too-large" || plan.status === "unsupported") {
    const { first } = plan;
    const more = files.length > 1 ? ` and ${files.length - 1} more` : "";
    card = (
      <>
        <Header
          icon={KIND_ICON[first.kind]}
          title={first.name + more}
          subtitle={`${typeName(first)} \u00b7 ${formatSize(first.sizeBytes)}`}
          onClose={close}
        />
        <div className="px-4 pb-4">
          <p className="text-sm font-medium">
            {plan.status === "too-large" ? TOO_LARGE_MESSAGE : "Nyx can't read this kind of file"}
          </p>
          <p className="mt-1 text-xs leading-4 text-muted-foreground">
            {plan.status === "too-large"
              ? "Try a smaller file, or split it into parts."
              : "Try a PDF, Word, Excel, text, Markdown, CSV or image file."}
          </p>
        </div>
      </>
    );
  } else if (!loaded) {
    card = (
      <div className="flex items-start gap-3 p-4" aria-busy="true">
        <Skeleton className="size-10 rounded-lg" />
        <div className="flex-1 space-y-2 pt-1">
          <Skeleton className="h-3.5 w-2/3" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      </div>
    );
  } else if (loadError) {
    card = (
      <>
        <Header icon={FileX} title="Could not read the drop" onClose={close} />
        <p role="alert" className="px-4 pb-4 text-xs leading-4 text-destructive">
          {loadError}
        </p>
      </>
    );
  } else {
    card = (
      <Header
        icon={FileText}
        title="Nothing to read yet"
        subtitle="Drop a file on Nyx to get started."
        onClose={close}
      />
    );
  }

  return (
    // The host centres the window on the pet when it sits beside it, so the card is centred in it.
    <main className="flex min-h-screen items-center p-3">
      <Card className="w-full gap-0 overflow-hidden py-0 shadow-lg">{card}</Card>
    </main>
  );
}

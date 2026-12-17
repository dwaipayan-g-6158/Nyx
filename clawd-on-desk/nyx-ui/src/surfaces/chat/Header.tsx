import { EyeOff, LayoutPanelLeft, MessageCircle, MessagesSquare, PanelLeft, PanelRight, SquarePen, X } from "lucide-react";
import type { ReactNode } from "react";
import type { HealthState } from "@/lib/chat/health";
import type { ChatMode } from "@/lib/chat/ports";
import { NyxMark } from "./NyxMark";
import { STRINGS } from "./strings";

const MODES: { id: ChatMode; label: string; icon: ReactNode }[] = [
  { id: "compact", label: STRINGS.compact, icon: <MessageCircle aria-hidden /> },
  { id: "conversation", label: STRINGS.conversation, icon: <MessagesSquare aria-hidden /> },
  { id: "workspace", label: STRINGS.workspace, icon: <PanelRight aria-hidden /> },
];

const STATUS: Record<HealthState["kind"], { label: string; tone: string }> = {
  online: { label: STRINGS.statusReady, tone: "bg-[var(--nyx-ok)]" },
  checking: { label: STRINGS.statusChecking, tone: "bg-[var(--nyx-muted)]" },
  loading: { label: STRINGS.statusLoading, tone: "bg-amber-400" },
  offline: { label: STRINGS.statusOffline, tone: "bg-[var(--nyx-danger)]" },
  error: { label: STRINGS.statusError, tone: "bg-[var(--nyx-danger)]" },
};

const iconBtn =
  "nyx-no-drag inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&_svg]:size-4";

export function Header({
  mode,
  onMode,
  health,
  incognito,
  historyOpen,
  onToggleHistory,
  onNew,
  onClose,
  engineSlot,
}: {
  mode: ChatMode;
  onMode: (m: ChatMode) => void;
  health: HealthState;
  incognito: boolean;
  historyOpen: boolean;
  onToggleHistory: () => void;
  onNew: () => void;
  onClose: () => void;
  engineSlot?: ReactNode;
}) {
  const status = STATUS[health.kind];
  return (
    <header className="nyx-drag flex h-11 shrink-0 items-center gap-1 border-b border-border bg-card pr-1 pl-2 select-none">
      {mode !== "compact" ? (
        <button type="button" className={iconBtn} onClick={onToggleHistory} aria-label={historyOpen ? STRINGS.hideHistory : STRINGS.showHistory} aria-pressed={historyOpen} title={historyOpen ? STRINGS.hideHistory : STRINGS.showHistory}>
          {historyOpen ? <LayoutPanelLeft aria-hidden /> : <PanelLeft aria-hidden />}
        </button>
      ) : null}
      <div className="flex min-w-0 items-center gap-2 pl-1">
        <NyxMark size={22} />
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-[13px] font-semibold">{STRINGS.title}</span>
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title={status.label}>
            <span aria-hidden className={"size-1.5 shrink-0 rounded-full " + status.tone} />
            <span className="truncate [@media(max-width:400px)]:sr-only">{status.label}</span>
          </span>
        </div>
        {incognito ? (
          <span className="nyx-no-drag inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground" title={STRINGS.incognitoHint}>
            <EyeOff aria-hidden className="size-3" />
            {STRINGS.incognito}
          </span>
        ) : null}
      </div>
      <div className="min-w-2 flex-1" />
      {engineSlot ? <div className="nyx-no-drag">{engineSlot}</div> : null}
      <div role="radiogroup" aria-label={STRINGS.modes} className="nyx-no-drag flex items-center rounded-lg bg-secondary p-0.5">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            aria-label={m.label}
            title={m.label}
            onClick={() => onMode(m.id)}
            className="inline-flex h-7 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-checked:bg-card aria-checked:text-foreground aria-checked:shadow-sm [&_svg]:size-4"
          >
            {m.icon}
          </button>
        ))}
      </div>
      <button type="button" className={iconBtn} onClick={onNew} aria-label={STRINGS.newChat} title={STRINGS.newChat}>
        <SquarePen aria-hidden />
      </button>
      <button type="button" className={iconBtn + " nyx-close"} onClick={onClose} aria-label={STRINGS.close} title={STRINGS.close}>
        <X aria-hidden />
      </button>
    </header>
  );
}

import { Cloud, CloudOff, EyeOff, LayoutPanelLeft, MessageCircle, MessagesSquare, PanelLeft, PanelRight, Search, SquarePen, Trash2, X } from "lucide-react";
import type { ReactNode } from "react";
import { modelLabel, type EngineInfo } from "@/lib/chat/engine";
import type { HealthState } from "@/lib/chat/health";
import type { ChatMode } from "@/lib/chat/ports";
import { NyxMark } from "./NyxMark";
import { useChatStrings, type ChatStrings } from "./strings";

const modes = (S: ChatStrings): { id: ChatMode; label: string; icon: ReactNode }[] => [
  { id: "compact", label: S.compact, icon: <MessageCircle aria-hidden /> },
  { id: "conversation", label: S.conversation, icon: <MessagesSquare aria-hidden /> },
  { id: "workspace", label: S.workspace, icon: <PanelRight aria-hidden /> },
];

// The dot carries a soft halo of its own colour, so the state reads at a glance without the word (which steps aside when the row is tight).
const statusOf = (S: ChatStrings): Record<HealthState["kind"], { label: string; tone: string }> => ({
  online: { label: S.statusReady, tone: "bg-[var(--nyx-ok)] shadow-[0_0_0_3px_color-mix(in_srgb,var(--nyx-ok)_20%,transparent)]" },
  checking: { label: S.statusChecking, tone: "bg-[var(--nyx-muted)] shadow-[0_0_0_3px_color-mix(in_srgb,var(--nyx-muted)_20%,transparent)]" },
  loading: { label: S.statusLoading, tone: "animate-pulse bg-amber-400 shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-amber-400)_22%,transparent)]" },
  offline: { label: S.statusOffline, tone: "bg-[var(--nyx-danger)] shadow-[0_0_0_3px_color-mix(in_srgb,var(--nyx-danger)_20%,transparent)]" },
  error: { label: S.statusError, tone: "bg-[var(--nyx-danger)] shadow-[0_0_0_3px_color-mix(in_srgb,var(--nyx-danger)_20%,transparent)]" },
});

// Claude wears the accent; the local model after a failed Claude call is quieter, with only its icon in amber to say something went wrong.
const chipTone = {
  claude: "border-[color-mix(in_srgb,var(--nyx-primary)_32%,transparent)] bg-[color-mix(in_srgb,var(--nyx-primary)_13%,transparent)] text-[var(--nyx-primary-soft)]",
  fallback: "border-border bg-secondary text-muted-foreground [&>svg]:text-amber-500",
};

/** The chip for the engine that answered: Claude, or the local model after Claude failed. A plain local reply has none. */
function engineChipOf(S: ChatStrings, engine: EngineInfo | null | undefined) {
  if (engine?.engine === "claude") {
    const label = engine.model ? modelLabel(engine.model) : undefined;
    return { Icon: Cloud, head: S.engineClaude, detail: label, name: S.engineClaudeAnswered(label), tone: chipTone.claude };
  }
  if (engine?.engine === "local" && engine.fallback) return { Icon: CloudOff, head: S.engineLocal, detail: S.engineClaudeUnavailable, name: S.engineLocalFallbackAnswered, tone: chipTone.fallback };
  return null;
}

const iconBtn =
  "nyx-no-drag inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&_svg]:size-4";

/** A hairline between the groups of controls. It goes first when the row is short (the groups still read apart by their gaps). */
const divider = <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-border [@media(max-width:480px)]:hidden" />;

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
  engine,
  canFind = false,
  findOpen = false,
  onFind,
  compact = false,
  canDelete = false,
  onDelete,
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
  /** Which engine answered the latest reply (Claude or the local model); null or absent shows no chip. */
  engine?: EngineInfo | null;
  /** Find in the open conversation: offered when the window is big enough and there is a thread to search. */
  canFind?: boolean;
  findOpen?: boolean;
  onFind?: () => void;
  /** Compact mode: a 36 px header instead of 44 px. */
  compact?: boolean;
  /** Delete the open conversation: offered once there is one, in every window size (Compact has no history list). */
  canDelete?: boolean;
  onDelete?: () => void;
}) {
  const S = useChatStrings();
  const status = statusOf(S)[health.kind];
  const chip = engineChipOf(S, engine);
  return (
    <header className={"nyx-drag flex shrink-0 " + (compact ? "h-9" : "h-11") + " items-center gap-1 border-b border-border bg-gradient-to-b from-card to-[color-mix(in_srgb,var(--nyx-surface)_94%,var(--nyx-bg))] pr-1 pl-2 select-none"}>
      {mode !== "compact" ? (
        <button type="button" className={iconBtn} onClick={onToggleHistory} aria-label={historyOpen ? S.hideHistory : S.showHistory} aria-pressed={historyOpen} title={historyOpen ? S.hideHistory : S.showHistory}>
          {historyOpen ? <LayoutPanelLeft aria-hidden /> : <PanelLeft aria-hidden />}
        </button>
      ) : null}
      <div className="flex min-w-0 items-center gap-2 pl-1">
        <NyxMark size={22} state="idle" />
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-[13px] font-semibold tracking-tight">{S.title}</span>
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title={status.label}>
            <span aria-hidden className={"size-1.5 shrink-0 rounded-full " + status.tone} />
            {/* With the engine chip the row is short of room up to about 620px: the dot keeps the state, the word steps aside (still read aloud, and in the tooltip). */}
            <span className={"truncate " + (chip ? "[@media(max-width:625px)]:sr-only" : "[@media(max-width:400px)]:sr-only")}>{status.label}</span>
          </span>
        </div>
        {incognito ? (
          <span className="nyx-no-drag inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground" title={S.incognitoHint}>
            <EyeOff aria-hidden className="size-3" />
            {S.incognito}
          </span>
        ) : null}
        {chip ? (
          <span role="status" aria-label={chip.name} title={chip.name} className={"nyx-no-drag inline-flex min-w-7 shrink items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium " + chip.tone}>
            <chip.Icon aria-hidden className="size-3 shrink-0" />
            {/* Room is short: under 520px only the first word shows, and under 400px only the icon (the name stays for screen readers). */}
            <span className="truncate [@media(max-width:400px)]:sr-only">
              {chip.head}
              {chip.detail ? <span className="[@media(max-width:520px)]:hidden">{" · " + chip.detail}</span> : null}
            </span>
          </span>
        ) : null}
      </div>
      <div className="min-w-2 flex-1" />
      {engineSlot ? <div className="nyx-no-drag [&>button]:rounded-lg [&>button]:text-muted-foreground [&>button:hover]:text-foreground [&>button[aria-expanded=true]]:bg-accent [&>button[aria-expanded=true]]:text-foreground">{engineSlot}</div> : null}
      {engineSlot ? divider : null}
      <div role="radiogroup" aria-label={S.modes} className="nyx-no-drag flex items-center rounded-lg bg-secondary p-0.5">
        {modes(S).map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            aria-label={m.label}
            title={m.label}
            onClick={() => onMode(m.id)}
            className="inline-flex h-7 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-checked:bg-[color-mix(in_srgb,var(--nyx-primary)_22%,transparent)] aria-checked:text-[var(--nyx-primary-soft)] aria-checked:shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--nyx-primary)_38%,transparent)] [&_svg]:size-4"
          >
            {m.icon}
          </button>
        ))}
      </div>
      {divider}
      {canFind ? (
        <button type="button" className={iconBtn + " aria-pressed:bg-accent aria-pressed:text-foreground"} onClick={onFind} aria-label={S.find} aria-pressed={findOpen} title={S.find + " (Ctrl+F)"}>
          <Search aria-hidden />
        </button>
      ) : null}
      {canDelete ? (
        <button type="button" className={iconBtn + " hover:bg-[color-mix(in_srgb,var(--nyx-danger)_16%,transparent)] hover:text-[var(--nyx-danger)]"} onClick={onDelete} aria-label={S.deleteChat} title={S.deleteChat}>
          <Trash2 aria-hidden />
        </button>
      ) : null}
      <button type="button" className={iconBtn} onClick={onNew} aria-label={S.newChat} title={S.newChat}>
        <SquarePen aria-hidden />
      </button>
      {divider}
      <button type="button" className={iconBtn + " nyx-close"} onClick={onClose} aria-label={S.close} title={S.close}>
        <X aria-hidden />
      </button>
    </header>
  );
}

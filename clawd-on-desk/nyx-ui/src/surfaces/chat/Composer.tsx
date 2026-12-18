import { ArrowUp, Crop, FileText, Mic, Paperclip, Square, X } from "lucide-react";
import { useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { useChatStrings } from "./strings";

const MAX_HEIGHT = 168;

function IconButton({ label, onClick, disabled, pressed, children }: { label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-accent aria-pressed:text-[var(--nyx-primary-soft)] [&_svg]:size-[18px]"
    >
      {children}
    </button>
  );
}

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  onAttach,
  onSnip,
  onMic,
  busy,
  disabled,
  attached = 0,
  snipThumb = null,
  snipping = false,
  onDetach,
  micActive = false,
  hint = false,
  draft = "",
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  onAttach: () => void;
  /** Present only where a screen snip works; the button is left out without it. */
  onSnip?: () => void;
  onMic: () => void;
  busy: boolean;
  disabled: boolean;
  attached?: number;
  /** The thumbnail of an attached screen snip; its chip stands in for the file chip. */
  snipThumb?: string | null;
  /** A snip is being taken: the button waits. */
  snipping?: boolean;
  onDetach?: () => void;
  micActive?: boolean;
  hint?: boolean;
  draft?: string;
}) {
  const S = useChatStrings();
  const ref = useRef<HTMLTextAreaElement>(null);

  // Grow with the text up to MAX_HEIGHT, then scroll.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight || 0, MAX_HEIGHT) + "px";
  }, [value]);

  const canSend = !disabled && !busy && value.trim().length > 0;
  const send = () => { if (canSend) onSend(value); };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    send();
  };

  return (
    <div className="shrink-0 px-3 pt-1 pb-3">
      <div className="nyx-composer rounded-xl border border-border bg-card shadow-sm transition-shadow">
        {snipThumb ? (
          <div className="flex px-2.5 pt-2.5">
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-secondary py-1 pr-1 pl-1 text-xs text-foreground">
              <img src={snipThumb} alt="" className="h-5 max-w-24 shrink-0 rounded-sm object-contain" />
              <span className="truncate">{S.snipLabel}</span>
              <button
                type="button"
                aria-label={S.snipRemove}
                title={S.snipRemove}
                onClick={onDetach}
                className="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <X aria-hidden className="size-3" />
              </button>
            </span>
          </div>
        ) : attached > 0 ? (
          <div className="flex px-2.5 pt-2.5">
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-secondary py-1 pr-1 pl-2 text-xs text-foreground">
              <FileText aria-hidden className="size-3.5 shrink-0 text-[var(--nyx-primary-soft)]" />
              <span className="truncate">{S.sourceLabel(attached)}</span>
              <button
                type="button"
                aria-label={S.sourceChip(attached)}
                title={S.sourceChip(attached)}
                onClick={onDetach}
                className="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <X aria-hidden className="size-3" />
              </button>
            </span>
          </div>
        ) : null}
        {draft ? <p className="truncate px-3.5 pt-2 text-xs text-muted-foreground italic">{draft}</p> : null}
        <textarea
          ref={ref}
          rows={1}
          aria-label={S.askNyx}
          placeholder={disabled ? S.placeholderOffline : S.placeholder}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKey}
          className="block max-h-[168px] min-h-[44px] w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-[14px] leading-6 text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
        />
        <div className="flex items-center gap-0.5 px-2 pb-2">
          <IconButton label={S.attach} onClick={onAttach} disabled={disabled || busy}>
            <Paperclip aria-hidden />
          </IconButton>
          {onSnip ? (
            <IconButton label={S.snip} onClick={onSnip} disabled={disabled || busy || snipping}>
              <Crop aria-hidden />
            </IconButton>
          ) : null}
          <IconButton label={S.voice} onClick={onMic} pressed={micActive} disabled={disabled}>
            <Mic aria-hidden />
          </IconButton>
          <span className="min-w-0 flex-1 truncate px-2 text-[11px] text-muted-foreground">{hint ? S.sendHint : ""}</span>
          {busy ? (
            <button
              type="button"
              aria-label={S.stop}
              title={S.stop}
              onClick={onStop}
              className="inline-flex size-8 items-center justify-center rounded-full border border-border bg-secondary text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Square aria-hidden className="size-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              aria-label={S.send}
              title={S.send}
              onClick={send}
              disabled={!canSend}
              className="nyx-send inline-flex size-8 items-center justify-center rounded-full text-white shadow-sm transition-[background-color,opacity,transform] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 disabled:cursor-not-allowed"
            >
              <ArrowUp aria-hidden className="size-[18px]" strokeWidth={2.25} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

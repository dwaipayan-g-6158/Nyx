import { PawPrint } from "lucide-react";
import { cn } from "@/lib/utils";
import { useChatStrings } from "./strings";
import { prefersReducedMotion } from "./voice/motion";

/**
 * One line from the coding agent, above the thread. The live region is always in the page
 * (an element added together with its text is not announced); the toast is never focusable.
 */
export function NarrationToast({ text }: { text: string | null }) {
  const S = useChatStrings();
  return (
    <div role="status" aria-live="polite" aria-label={S.narration} className="shrink-0 empty:hidden">
      {text ? (
        <div
          data-narration
          className={cn(
            "mx-3 mt-2 flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-[13px] leading-5 text-foreground shadow-sm",
            !prefersReducedMotion() && "nyx-toast-in",
          )}
        >
          <PawPrint aria-hidden className="size-3.5 shrink-0 text-[var(--nyx-primary-soft)]" />
          <span className="min-w-0 flex-1 truncate">{text}</span>
        </div>
      ) : null}
    </div>
  );
}

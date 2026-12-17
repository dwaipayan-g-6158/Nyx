import { CircleAlert, Loader2, RotateCw } from "lucide-react";
import type { HealthState } from "@/lib/chat/health";
import { Button } from "@/components/ui/button";
import { STRINGS } from "./strings";

export function OfflineBanner({ health, onRetry }: { health: HealthState; onRetry: () => void }) {
  if (health.kind === "loading") {
    return (
      <div role="status" className="mx-3 mt-2 flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-sm">
        <Loader2 aria-hidden className="nyx-spin size-4 shrink-0 text-[var(--nyx-primary-soft)]" />
        <div className="min-w-0">
          <p className="font-medium">{STRINGS.loading}</p>
          <p className="text-xs text-muted-foreground">{STRINGS.loadingDetail}</p>
        </div>
      </div>
    );
  }
  if (health.kind !== "offline" && health.kind !== "error") return null;
  return (
    <div role="alert" className="nyx-banner-warn mx-3 mt-2 flex items-start gap-3 rounded-lg px-3 py-2.5 text-sm">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-foreground">{STRINGS.offline}</p>
        <p className="mt-0.5 text-xs break-words text-muted-foreground">{health.detail || STRINGS.offlineDetail}</p>
      </div>
      <Button size="sm" variant="outline" className="h-7 shrink-0 px-2.5 text-xs" onClick={onRetry}>
        <RotateCw aria-hidden className="size-3.5" />
        {STRINGS.retry}
      </Button>
    </div>
  );
}

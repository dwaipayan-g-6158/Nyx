import { useMemo, useState } from "react";
import { ChevronRightIcon, CpuIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT, type T } from "@/i18n";
import type { NyxBridge } from "@/lib/bridge";
import { createEngineApi, type EngineState, type EngineStatus } from "@/lib/bridge/engine";
import { useEngineStatus } from "./useEngineStatus";

const DASH = "\u2014";

function deviceLabel(device: string | null, t: T): string {
  if (!device) return DASH;
  if (device === "cpu") return t("engine.deviceCpu");
  if (device === "vulkan") return t("engine.deviceVulkan");
  if (device === "mps") return t("engine.deviceMetal");
  return device.toUpperCase();
}

function memoryLabel(mb: number | null): string {
  if (mb === null) return DASH;
  return mb >= 1024 ? (mb / 1024).toFixed(1) + " GB" : Math.round(mb) + " MB";
}

const STATE_KEY = {
  ready: "engine.stateReady",
  starting: "engine.stateStarting",
  error: "engine.stateError",
  offline: "engine.stateOffline",
} as const;

const STATE_DOT: Record<EngineState, string> = {
  ready: "bg-[color:var(--nyx-ok)]",
  starting: "bg-[color:var(--nyx-ai)]",
  error: "bg-[color:var(--nyx-danger)]",
  offline: "bg-muted-foreground",
};

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium">{children}</dd>
    </div>
  );
}

function StatusPanel({ bridge, status, onAdvanced, refresh }: {
  bridge: NyxBridge;
  status: EngineStatus | null;
  onAdvanced(): void;
  refresh(): Promise<void>;
}) {
  const t = useT();
  const api = useMemo(() => createEngineApi(bridge), [bridge]);
  const [measuring, setMeasuring] = useState(false);
  const [measured, setMeasured] = useState<number | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const offline = status !== null && status.state === "offline";
  const rate = measured ?? status?.tokensPerSec ?? null;

  async function measure() {
    if (measuring) return;
    setMeasuring(true);
    setFailure(null);
    try {
      const result = await api.benchmark();
      setMeasured(result.rate);
      void refresh();
    } catch (err) {
      setFailure(err instanceof Error ? err.message : String(err));
    } finally {
      setMeasuring(false);
    }
  }

  return (
    <>
      <div className="flex items-center justify-between px-4 pt-3.5 pb-2.5">
        <h2 className="text-sm font-semibold">{t("engine.title")}</h2>
        {offline ? <span className="text-[13px] text-muted-foreground">{t("engine.offline")}</span> : null}
      </div>
      <dl className="border-t border-border/60 text-sm [&>*+*]:border-t [&>*+*]:border-border/50">
        <Item label={t("engine.status")}>
          {status ? (
            <span className="inline-flex items-center gap-2">
              <span className={cn("size-2 rounded-full", STATE_DOT[status.state])} aria-hidden="true" />
              {t(STATE_KEY[status.state])}
            </span>
          ) : (
            DASH
          )}
        </Item>
        <Item label={t("engine.processing")}>{t("engine.processingLocal")}</Item>
        <Item label={t("engine.acceleration")}>{deviceLabel(offline ? null : (status?.device ?? null), t)}</Item>
        <Item label={t("engine.memory")}>{memoryLabel(offline ? null : (status?.rssMb ?? null))}</Item>
        <Item label={t("engine.speed")}>
          {offline || !status ? DASH : rate !== null ? t("engine.rate", { rate: rate.toFixed(1) }) : t("engine.notMeasured")}
        </Item>
      </dl>
      {failure ? <p className="px-4 pb-1 text-[13px] text-[color:var(--nyx-danger)]">{failure}</p> : null}
      <div className="flex flex-col gap-1 border-t border-border/60 p-2">
        {!offline && status ? (
          <Button variant="outline" size="sm" disabled={measuring || status.state !== "ready"} onClick={() => void measure()}>
            {measuring ? t("engine.measuring") : t("engine.measure")}
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" className="justify-between font-normal" onClick={onAdvanced}>
          {t("engine.advanced")}
          <ChevronRightIcon className="text-muted-foreground" aria-hidden="true" />
        </Button>
      </div>
    </>
  );
}

/** The engine's live status. The chat header mounts it; nothing is polled until it is opened. */
export function EnginePopover({ bridge, onAdvanced }: { bridge: NyxBridge; onAdvanced?: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const api = useMemo(() => createEngineApi(bridge), [bridge]);
  const { status, refresh } = useEngineStatus(api, open);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={t("engine.title")}>
          <CpuIcon aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <StatusPanel
          bridge={bridge}
          status={status}
          refresh={refresh}
          onAdvanced={() => {
            setOpen(false);
            if (onAdvanced) onAdvanced();
            else void bridge.app.openSurface("settings", { section: "ai-engine" }).catch(() => {});
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

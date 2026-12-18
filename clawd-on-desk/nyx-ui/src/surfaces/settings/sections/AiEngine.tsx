import { useEffect, useMemo, useRef, useState } from "react";
import { CpuIcon } from "lucide-react";
import { cn } from "cn";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { T } from "@/i18n";
import { createEngineApi, type ProfileId, type ProfileInfo, type Runtime } from "@/lib/bridge/engine";
import type { SectionProps } from "../sections";
import { CloudGroup } from "../engine/CloudGroup";
import { ProfilePicker } from "../engine/ProfilePicker";
import { Group, Row, SectionHeader } from "../ui";

function runningText(runtime: Runtime, t: T): string {
  return t("settings.engine.running", {
    ctx: runtime.ctx.toLocaleString("en-US"),
    threads: runtime.threads > 0 ? t("settings.engine.threadsN", { n: runtime.threads }) : t("settings.engine.threadsAuto"),
    device: runtime.device === "vulkan" ? t("engine.deviceVulkan") : t("engine.deviceCpu"),
  });
}

type Apply = { phase: "idle" } | { phase: "applying" } | { phase: "done" | "fellBack" } | { phase: "error"; message: string };

export default function AiEngine({ bridge, settings, t }: SectionProps) {
  const api = useMemo(() => createEngineApi(bridge), [bridge]);
  const [info, setInfo] = useState<ProfileInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ProfileId>("balanced");
  const [apply, setApply] = useState<Apply>({ phase: "idle" });
  const applying = useRef(false);

  useEffect(() => {
    let alive = true;
    api.getProfile().then(
      (next) => {
        if (!alive) return;
        setInfo(next);
        setSelected(next.profile);
      },
      (err: unknown) => {
        if (alive) setLoadError(err instanceof Error ? err.message : String(err));
      },
    );
    return () => {
      alive = false;
    };
  }, [api]);

  async function applySelected() {
    if (!info || applying.current || selected === info.profile) return;
    applying.current = true;
    setApply({ phase: "applying" });
    try {
      const result = await api.applyProfile(selected);
      setInfo({ ...info, profile: result.profile, runtime: result.runtime });
      setSelected(result.profile);
      setApply({ phase: result.fellBackToCpu ? "fellBack" : "done" });
    } catch (err) {
      setSelected(info.profile);
      setApply({ phase: "error", message: err instanceof Error ? err.message : String(err) });
    } finally {
      applying.current = false;
    }
  }

  const header = <SectionHeader title={t("settings.engine.title")} description={t("settings.engine.subtitle")} />;
  // The Claude group does not depend on the local engine's details, and holds the off switch and Remove key,
  // so it shows in every branch below. Its key keeps React from remounting it (a second getState and
  // refresh) when the profile arrives and the siblings around it change.
  const cloud = <CloudGroup key="cloud" bridge={bridge} t={t} onSettingsChanged={settings.reload} />;

  if (loadError) {
    return (
      <>
        {header}
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
        {cloud}
      </>
    );
  }
  if (!info) {
    return (
      <>
        {header}
        <div className="space-y-3" aria-hidden="true">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
        {cloud}
      </>
    );
  }

  const hardware = info.hardware;
  const hardwareLine =
    t("settings.engine.hardwareLine", { ram: hardware.ramGb, cores: hardware.cores }) +
    " \u00b7 " +
    (hardware.hasVulkan ? t("settings.engine.hardwareGpu") : t("settings.engine.hardwareNoGpu"));
  const pending = apply.phase === "applying";

  return (
    <>
      {header}
      <Group>
        <Row label={t("settings.engine.hardware")} description={hardwareLine} icon={<CpuIcon aria-hidden="true" />} />
        <Row label={t("settings.engine.now")} description={runningText(info.runtime, t)} />
      </Group>
      <Group title={t("settings.engine.profileLabel")}>
        <ProfilePicker value={selected} onChange={setSelected} recommended={info.recommended} current={info.profile} disabled={pending} t={t} />
      </Group>
      <div className="-mt-2 flex items-center gap-4">
        <p role="status" className={cn("min-w-0 flex-1 text-[13px]", apply.phase === "error" ? "text-[color:var(--nyx-danger)]" : "text-muted-foreground")}>
          {apply.phase === "applying"
            ? t("settings.engine.applying")
            : apply.phase === "done"
              ? t("settings.engine.applied")
              : apply.phase === "fellBack"
                ? t("settings.engine.fellBack")
                : apply.phase === "error"
                  ? apply.message
                  : t("settings.engine.note")}
        </p>
        <Button disabled={pending || selected === info.profile} onClick={() => void applySelected()}>
          {t("settings.engine.apply")}
        </Button>
      </div>
      {cloud}
    </>
  );
}

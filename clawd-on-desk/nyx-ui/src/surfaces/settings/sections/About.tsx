import { useEffect, useMemo, useState } from "react";
import { Heart } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { createAdvancedApi, type About as AboutInfo } from "@/lib/bridge/advanced";
import { PetMark } from "@/surfaces/onboarding/parts";
import { Facts } from "../facts";
import type { SectionProps } from "../sections";
import { Group, SectionHeader } from "../ui";

// "Created with love {heart} by Zoho and Dwai": the heart is a slot so each language can place it, and it beats.
// The accessible name is the sentence without the slot; the heart itself is decoration.
function Credit({ t }: Pick<SectionProps, "t">) {
  const text = t("settings.about.credit");
  const [before, after = ""] = text.split("{heart}");
  const label = text.replace("{heart}", "").replace(/\s{2,}/g, " ").trim();
  return (
    <p role="img" aria-label={label} className="mt-8 flex items-center justify-center gap-1.5 text-[13px] text-muted-foreground">
      <span aria-hidden="true">{before.trimEnd()}</span>
      <Heart aria-hidden="true" className="nyx-heartbeat size-4 shrink-0 fill-current text-rose-500" />
      <span aria-hidden="true">{after.trimStart()}</span>
    </p>
  );
}

type Loaded = { state: "loading" } | { state: "unavailable" } | { state: "ready"; about: AboutInfo };

function readAbout(value: unknown): AboutInfo | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const text = (x: unknown) => (typeof x === "string" ? x : "");
  if (!text(v.version)) return null;
  return { version: text(v.version), appName: text(v.appName) || "Nyx", repoUrl: text(v.repoUrl), license: text(v.license), copyright: text(v.copyright) };
}

export default function About({ bridge, t }: SectionProps) {
  const api = useMemo(() => createAdvancedApi(bridge), [bridge]);
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });

  useEffect(() => {
    let alive = true;
    api.getAbout().then(
      (value) => {
        const about = readAbout(value);
        if (alive) setLoaded(about ? { state: "ready", about } : { state: "unavailable" });
      },
      () => {
        if (alive) setLoaded({ state: "unavailable" });
      },
    );
    return () => {
      alive = false;
    };
  }, [api]);

  const header = <SectionHeader title={t("settings.about.title")} description={t("settings.about.subtitle")} />;
  if (loaded.state === "loading") {
    return (
      <>
        {header}
        <div className="space-y-3" aria-hidden="true">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </>
    );
  }
  if (loaded.state === "unavailable") {
    return (
      <>
        {header}
        <Alert>
          <AlertDescription>{t("settings.about.unavailable")}</AlertDescription>
        </Alert>
      </>
    );
  }

  const { about } = loaded;
  const facts = [
    { label: t("settings.about.license"), value: about.license },
    { label: t("settings.about.copyright"), value: about.copyright },
  ].filter((fact) => fact.value);

  return (
    <>
      {header}
      <section className="mb-6 flex items-center gap-5 rounded-lg border border-border/70 bg-card p-5 shadow-xs">
        <PetMark className="size-[72px]" />
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight">{about.appName}</h2>
          <p className="text-sm text-muted-foreground">{t("settings.about.version", { version: about.version })}</p>
          <p className="mt-2 text-[13px] leading-[18px] text-muted-foreground">{t("settings.about.tagline")}</p>
        </div>
      </section>
      {facts.length ? (
        <Group>
          <Facts items={facts} />
        </Group>
      ) : null}
      <Credit t={t} />
    </>
  );
}

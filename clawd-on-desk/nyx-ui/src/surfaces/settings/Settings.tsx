import { Component, Suspense, lazy, useEffect, useMemo, useState, type ComponentType, type ErrorInfo, type ReactNode } from "react";
import { cn } from "cn";
import { CircleAlertIcon, XIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LangProvider, createT, resolveLang } from "@/i18n";
import { applyA11y } from "@/lib/a11y";
import type { SurfaceProps } from "@/surfaces/registry";
import { useSettings } from "@/lib/settings";
import { SECTIONS, isSectionId, type SectionId, type SectionProps } from "./sections";

const LAZY = new Map<SectionId, ComponentType<SectionProps>>();
function lazySection(id: SectionId): ComponentType<SectionProps> {
  let component = LAZY.get(id);
  if (!component) {
    const section = SECTIONS.find((s) => s.id === id)!;
    component = lazy(section.load);
    LAZY.set(id, component);
  }
  return component;
}

// A section chunk that fails to load must not blank the window.
class SectionBoundary extends Component<{ message: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {}
  render() {
    return this.state.failed ? (
      <Alert variant="destructive">
        <CircleAlertIcon />
        <AlertTitle>{this.props.message}</AlertTitle>
      </Alert>
    ) : (
      this.props.children
    );
  }
}

function initialSection(): SectionId {
  const wanted = new URLSearchParams(window.location.search).get("section");
  return isSectionId(wanted) && SECTIONS.some((s) => s.id === wanted) ? wanted : SECTIONS[0].id;
}

function SectionSkeleton() {
  return (
    <div className="space-y-3" aria-hidden="true">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}

export default function Settings({ bridge }: SurfaceProps) {
  const settings = useSettings(bridge);
  const { snapshot } = settings;
  const storedLang = typeof snapshot?.lang === "string" ? snapshot.lang : "system";
  const lang = resolveLang(storedLang, navigator.language);
  const t = useMemo(() => createT(lang), [lang]);
  const [active, setActive] = useState<SectionId>(initialSection);

  // app.openSurface({ id: "settings", section }) on the open window (the chat's engine popover, Memory).
  useEffect(
    () =>
      bridge.on("app", "section", (data) => {
        const wanted = data && typeof data === "object" ? (data as { section?: unknown }).section : null;
        if (typeof wanted === "string" && isSectionId(wanted) && SECTIONS.some((s) => s.id === wanted)) setActive(wanted);
      }),
    [bridge],
  );

  // Theme, contrast and motion follow what the controller has stored, never a pending click.
  useEffect(() => {
    if (snapshot) applyA11y(document.documentElement, snapshot);
  }, [snapshot]);

  const Active = lazySection(active);

  function moveFocus(from: number, key: string) {
    const last = SECTIONS.length - 1;
    const next = key === "ArrowDown" ? (from >= last ? 0 : from + 1) : key === "ArrowUp" ? (from <= 0 ? last : from - 1) : key === "Home" ? 0 : last;
    document.getElementById("settings-tab-" + SECTIONS[next].id)?.focus();
  }

  return (
    <LangProvider lang={lang}>
      <div className="flex h-screen overflow-hidden bg-background text-foreground">
        <nav className="flex w-60 shrink-0 flex-col overflow-y-auto px-3 pt-5 pb-3 [scrollbar-width:thin]">
          <h2 className="px-3 pb-4 text-lg font-semibold tracking-tight">{t("settings.title")}</h2>
          <div role="tablist" aria-orientation="vertical" aria-label={t("settings.nav.label")} className="flex flex-col gap-px">
            {SECTIONS.map((section, index) => {
              const selected = section.id === active;
              const Icon = section.icon;
              return (
                <button
                  key={section.id}
                  id={"settings-tab-" + section.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="settings-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActive(section.id)}
                  onKeyDown={(event) => {
                    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
                      event.preventDefault();
                      moveFocus(index, event.key);
                    }
                  }}
                  className={cn(
                    "relative flex h-9 shrink-0 items-center gap-3 rounded-md px-3 text-left text-sm outline-none transition-colors",
                    "hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring/60",
                    selected && "bg-foreground/[0.07] font-medium before:absolute before:top-2 before:left-0 before:h-5 before:w-[3px] before:rounded-full before:bg-primary",
                  )}
                >
                  <Icon className={cn("size-[18px] shrink-0", selected ? "text-[color:var(--nyx-primary-soft)]" : "text-muted-foreground")} aria-hidden="true" />
                  {t(section.labelKey)}
                </button>
              );
            })}
          </div>
        </nav>
        <main
          id="settings-panel"
          role="tabpanel"
          aria-labelledby={"settings-tab-" + active}
          className="min-w-0 flex-1 overflow-y-auto [scrollbar-width:thin]"
        >
          <div className="mx-auto max-w-[720px] px-10 pt-8 pb-12">
            {settings.error ? (
              <Alert variant="destructive" className="mb-5 grid-cols-[calc(var(--spacing)*4)_1fr_auto] gap-x-3">
                <CircleAlertIcon />
                <AlertTitle>{snapshot ? t("settings.saveFailed") : t("settings.loadFailed")}</AlertTitle>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="col-start-3 row-span-2 row-start-1 self-start"
                  aria-label={t("settings.dismiss")}
                  onClick={() => settings.setError(null)}
                >
                  <XIcon />
                </Button>
                <AlertDescription>{settings.error}</AlertDescription>
              </Alert>
            ) : null}
            {snapshot ? (
              <SectionBoundary key={active} message={t("settings.sectionFailed")}>
                <Suspense fallback={<SectionSkeleton />}>
                  <Active bridge={bridge} settings={settings} t={t} />
                </Suspense>
              </SectionBoundary>
            ) : settings.error ? null : (
              <div role="status" className="sr-only">
                {t("settings.loading")}
              </div>
            )}
          </div>
        </main>
      </div>
    </LangProvider>
  );
}

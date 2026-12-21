import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { listInstalledPets, type InstalledPet } from "@/lib/bridge/pets";
import { prefToPetSize, petSizeToPref } from "@/lib/settings";
import type { SectionProps } from "../sections";
import { ChoiceSelect, Group, RangeControl, Row, SectionHeader, Segmented, SwitchRow } from "../ui";

type Theme = "system" | "light" | "dark";

export default function Appearance({ bridge, settings, t }: SectionProps) {
  const s = settings.snapshot ?? {};
  const activePet = typeof s.theme === "string" ? s.theme : "";
  const [pets, setPets] = useState<InstalledPet[]>([]);

  // The list is read again when the pet changes and when this window gets focus back, so a pet
  // installed from the gallery shows up without reopening Settings.
  useEffect(() => {
    let alive = true;
    const load = () => {
      listInstalledPets(bridge).then(
        (list) => alive && setPets(list),
        () => undefined,
      );
    };
    load();
    window.addEventListener("focus", load);
    return () => {
      alive = false;
      window.removeEventListener("focus", load);
    };
  }, [bridge, activePet]);

  const petOptions = pets.map((pet) => ({ value: pet.id, label: pet.name }));
  if (activePet && !petOptions.some((o) => o.value === activePet)) petOptions.unshift({ value: activePet, label: activePet });
  const liveliness = (["calm", "playful", "hyper"] as const).find((v) => v === s.nyxPetLiveliness) ?? "playful";
  const theme: Theme = s.nyxTheme === "light" || s.nyxTheme === "dark" ? s.nyxTheme : "system";
  const [draft, setDraft] = useState<number | null>(null);
  const size = draft ?? prefToPetSize(typeof s.size === "string" ? s.size : undefined);

  // The pet follows the thumb while it drags (one preview in flight, the latest value wins);
  // the release commits the size.
  const previewBusy = useRef(false);
  const previewNext = useRef<number | null>(null);
  function previewSize(ui: number) {
    setDraft(ui);
    previewNext.current = ui;
    if (previewBusy.current) return;
    previewBusy.current = true;
    void (async () => {
      while (previewNext.current !== null) {
        const next = previewNext.current;
        previewNext.current = null;
        await bridge.settings.previewSize(petSizeToPref(next)).catch(() => undefined);
      }
      previewBusy.current = false;
    })();
  }
  async function commitSize(ui: number) {
    setDraft(ui);
    previewNext.current = null;
    const result = (await bridge.settings.endSizePreview(petSizeToPref(ui)).catch((err: unknown) => ({
      status: "error",
      message: err instanceof Error ? err.message : String(err),
    }))) as { status?: string; message?: string } | undefined;
    if (result && result.status === "error") settings.setError(result.message || "The pet could not be resized");
    await settings.reload();
    setDraft(null);
  }

  return (
    <>
      <SectionHeader title={t("settings.appearance.title")} description={t("settings.appearance.subtitle")} />
      <Group title={t("settings.appearance.display")}>
        <Row label={t("settings.appearance.theme")} description={t("settings.appearance.themeDesc")}>
          {({ labelId }) => (
            <Segmented<Theme>
              value={theme}
              labelledBy={labelId}
              onChange={(next) => void settings.update("nyxTheme", next)}
              options={[
                { value: "system", label: t("settings.appearance.themeSystem") },
                { value: "light", label: t("settings.appearance.themeLight") },
                { value: "dark", label: t("settings.appearance.themeDark") },
              ]}
            />
          )}
        </Row>
        <SwitchRow
          label={t("settings.appearance.contrast")}
          description={t("settings.appearance.contrastDesc")}
          checked={s.nyxHighContrast === true}
          onChange={(next) => void settings.update("nyxHighContrast", next)}
        />
        <SwitchRow
          label={t("settings.appearance.motion")}
          description={t("settings.appearance.motionDesc")}
          checked={s.nyxReducedMotion === true}
          onChange={(next) => void settings.update("nyxReducedMotion", next)}
        />
      </Group>
      <Group title={t("settings.appearance.pet")}>
        <Row label={t("settings.appearance.petChoice")} description={t("settings.appearance.petChoiceDesc")}>
          {({ labelId }) => (
            <>
              {petOptions.length > 0 ? (
                <ChoiceSelect
                  value={activePet || petOptions[0].value}
                  labelledBy={labelId}
                  className="w-52"
                  options={petOptions}
                  onChange={(next) => void settings.command("setThemeSelection", { themeId: next })}
                />
              ) : null}
              <Button variant="outline" size="sm" onClick={() => void bridge.app.openSurface("gallery")}>
                {t("settings.appearance.petBrowse")}
              </Button>
            </>
          )}
        </Row>
        <Row label={t("settings.appearance.petSize")} description={t("settings.appearance.petSizeDesc")}>
          {({ labelId }) => (
            <>
              <RangeControl value={size} min={1} max={100} labelledBy={labelId} onChange={previewSize} onCommit={(v) => void commitSize(v)} />
              <span className="w-10 text-right text-sm tabular-nums text-muted-foreground">{size}%</span>
            </>
          )}
        </Row>
        <SwitchRow
          label={t("settings.appearance.petLife")}
          description={t("settings.appearance.petLifeDesc")}
          checked={s.nyxPetLife !== false}
          onChange={(next) => void settings.update("nyxPetLife", next)}
        />
        <Row label={t("settings.appearance.petLiveliness")} description={t("settings.appearance.petLivelinessDesc")}>
          {({ labelId }) => (
            <ChoiceSelect
              value={liveliness}
              labelledBy={labelId}
              className="w-52"
              options={[
                { value: "calm", label: t("settings.appearance.petLivelinessCalm") },
                { value: "playful", label: t("settings.appearance.petLivelinessPlayful") },
                { value: "hyper", label: t("settings.appearance.petLivelinessHyper") },
              ]}
              onChange={(next) => void settings.update("nyxPetLiveliness", next)}
            />
          )}
        </Row>
      </Group>
    </>
  );
}

import { useState } from "react";
import { prefToPetSize, petSizeToPref } from "@/lib/settings";
import type { SectionProps } from "../sections";
import { Group, RangeControl, Row, SectionHeader, Segmented, SwitchRow } from "../ui";

type Theme = "system" | "light" | "dark";

export default function Appearance({ settings, t }: SectionProps) {
  const s = settings.snapshot ?? {};
  const theme: Theme = s.nyxTheme === "light" || s.nyxTheme === "dark" ? s.nyxTheme : "system";
  const [draft, setDraft] = useState<number | null>(null);
  const size = draft ?? prefToPetSize(typeof s.size === "string" ? s.size : undefined);

  // The slider drags freely; the pet is resized once, when the thumb is released.
  async function commitSize(ui: number) {
    setDraft(ui);
    await settings.command("resizePet", petSizeToPref(ui));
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
        <Row label={t("settings.appearance.petSize")} description={t("settings.appearance.petSizeDesc")}>
          {({ labelId }) => (
            <>
              <RangeControl value={size} min={1} max={100} labelledBy={labelId} onChange={setDraft} onCommit={(v) => void commitSize(v)} />
              <span className="w-10 text-right text-sm tabular-nums text-muted-foreground">{size}%</span>
            </>
          )}
        </Row>
      </Group>
    </>
  );
}

import type { SectionProps } from "../sections";
import { ChoiceSelect, Group, Row, SectionHeader, SwitchRow } from "../ui";

type Lang = "system" | "en" | "ko" | "ja";

export default function General({ settings, t }: SectionProps) {
  const s = settings.snapshot ?? {};
  const lang: Lang = s.lang === "en" || s.lang === "ko" || s.lang === "ja" ? s.lang : "system";
  return (
    <>
      <SectionHeader title={t("settings.general.title")} description={t("settings.general.subtitle")} />
      <Group>
        <SwitchRow
          label={t("settings.general.startup")}
          description={t("settings.general.startupDesc")}
          checked={s.openAtLogin === true}
          onChange={(next) => void settings.update("openAtLogin", next)}
        />
        <Row label={t("settings.general.language")} description={t("settings.general.languageDesc")}>
          {({ labelId }) => (
            <ChoiceSelect<Lang>
              value={lang}
              labelledBy={labelId}
              onChange={(next) => void settings.update("lang", next)}
              options={[
                { value: "system", label: t("settings.general.langSystem") },
                { value: "en", label: t("settings.general.langEn") },
                { value: "ko", label: t("settings.general.langKo") },
                { value: "ja", label: t("settings.general.langJa") },
              ]}
            />
          )}
        </Row>
      </Group>
      <p className="-mt-3 px-1 text-[13px] text-muted-foreground">{t("settings.general.languageNote")}</p>
    </>
  );
}

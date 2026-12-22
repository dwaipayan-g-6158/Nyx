import { CloudIcon, ShieldCheckIcon } from "lucide-react";
import type { SectionProps } from "../sections";
import { Group, Row, SectionHeader, SwitchRow } from "../ui";

export default function Privacy({ settings, t }: SectionProps) {
  const s = settings.snapshot ?? {};
  return (
    <>
      <SectionHeader title={t("settings.privacy.title")} description={t("settings.privacy.subtitle")} />
      <Group>
        <Row
          label={t("settings.privacy.local")}
          description={t("settings.privacy.localDesc")}
          icon={<ShieldCheckIcon className="text-[color:var(--nyx-ok)]" aria-hidden="true" />}
        />
        {s.nyxCloudEnabled === true ? (
          <Row label={t("settings.privacy.cloudOn")} description={t("settings.privacy.cloudOnDesc")} icon={<CloudIcon aria-hidden="true" />} />
        ) : null}
      </Group>
      <Group title={t("settings.privacy.network")}>
        <Row label={t("settings.privacy.calendar")} description={t("settings.privacy.calendarDesc")} />
        <SwitchRow
          label={t("settings.privacy.updates")}
          description={t("settings.privacy.updatesDesc")}
          checked={s.autoUpdateCheck === true}
          onChange={(next) => void settings.update("autoUpdateCheck", next)}
        />
      </Group>
    </>
  );
}

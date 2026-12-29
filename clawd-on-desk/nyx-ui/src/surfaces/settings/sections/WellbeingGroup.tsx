import { formatClock } from "../../reminders/model";
import type { SectionProps } from "../sections";
import { ChoiceSelect, Group, Row, SwitchRow } from "../ui";

// The values src/prefs.js accepts; host-contract.test.ts pins them to the host.
export const BREAK_MINUTES = [30, 50, 90];
export const LATE_HOURS = [20, 21, 22, 23, 0, 1];

const clock = (hour: number) => formatClock(new Date(2026, 0, 1, hour).getTime());

export default function WellbeingGroup({ settings, t }: Pick<SectionProps, "settings" | "t">) {
  const s = settings.snapshot ?? {};
  const off = s.nyxCare === false;
  const minutes = typeof s.nyxCareBreakMinutes === "number" ? s.nyxCareBreakMinutes : 50;
  const lateHour = typeof s.nyxCareLateHour === "number" ? s.nyxCareLateHour : 22;

  return (
    <Group title={t("settings.wellbeing.title")}>
      <SwitchRow
        label={t("settings.wellbeing.care")}
        description={t("settings.wellbeing.careDesc")}
        checked={!off}
        onChange={(next) => void settings.update("nyxCare", next)}
      />
      <Row label={t("settings.wellbeing.break")}>
        {({ labelId }) => (
          <ChoiceSelect
            value={String(minutes)}
            labelledBy={labelId}
            disabled={off}
            options={BREAK_MINUTES.map((n) => ({ value: String(n), label: t("settings.wellbeing.minutes", { n }) }))}
            onChange={(next) => void settings.update("nyxCareBreakMinutes", Number(next))}
          />
        )}
      </Row>
      <SwitchRow
        label={t("settings.wellbeing.water")}
        checked={s.nyxCareWater !== false}
        disabled={off}
        onChange={(next) => void settings.update("nyxCareWater", next)}
      />
      <SwitchRow
        label={t("settings.wellbeing.late")}
        checked={s.nyxCareLate !== false}
        disabled={off}
        onChange={(next) => void settings.update("nyxCareLate", next)}
      />
      <Row label={t("settings.wellbeing.lateFrom")}>
        {({ labelId }) => (
          <ChoiceSelect
            value={String(lateHour)}
            labelledBy={labelId}
            disabled={off}
            options={LATE_HOURS.map((hour) => ({ value: String(hour), label: clock(hour) }))}
            onChange={(next) => void settings.update("nyxCareLateHour", Number(next))}
          />
        )}
      </Row>
      <SwitchRow
        label={t("settings.wellbeing.humour")}
        checked={s.nyxCareHumour !== false}
        disabled={off}
        onChange={(next) => void settings.update("nyxCareHumour", next)}
      />
    </Group>
  );
}

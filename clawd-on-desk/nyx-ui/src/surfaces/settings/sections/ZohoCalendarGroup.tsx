import { useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { NyxBridge } from "@/lib/bridge";
import { calendarState, createCalendarApi, type CalendarState } from "@/lib/bridge/calendar";
import type { T } from "@/i18n";
import { Group, Row, SwitchRow } from "../ui";
import type { SectionProps } from "../sections";

const when = (ms: number) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));

export default function ZohoCalendarGroup({ bridge, settings, t }: { bridge: NyxBridge; settings?: SectionProps["settings"]; t: T }) {
  const api = useRef(createCalendarApi(bridge)).current;
  const [state, setState] = useState<CalendarState | null>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const off = api.onChanged(setState);
    api.state().then(setState, () => setState(null));
    return off;
  }, [api]);

  // Nothing is shown when the calendar domain is not there.
  if (!state) return null;

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const next = calendarState(await work());
      if (next) setState(next);
    } catch {
      setError(t("settings.calendar.failed"));
    } finally {
      setBusy(false);
    }
  };
  const connect = (event: FormEvent) => {
    event.preventDefault();
    if (!link.trim() || busy) return;
    void run(async () => {
      const result = await api.connect(link.trim());
      if (!result.ok) {
        setError(result.error ?? t("settings.calendar.failed"));
        return undefined;
      }
      setLink("");
      return api.state();
    });
  };

  const problem = error ?? state.error;
  return (
    <Group title={t("settings.calendar.title")}>
      {state.connected ? (
        <>
          <Row
            label={t("settings.calendar.connected", { host: state.host ?? "", tail: state.tail ?? "" })}
            description={state.checkedAt ? t("settings.calendar.checked", { when: when(state.checkedAt) }) : t("settings.calendar.notChecked")}
            icon={<CalendarClock aria-hidden="true" />}
          >
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void run(api.checkNow)}>
              {t("settings.calendar.checkNow")}
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => void run(api.disconnect)}>
              {t("settings.calendar.remove")}
            </Button>
          </Row>
          <Row
            label={state.next ? state.next.title : t("settings.calendar.none")}
            description={
              state.next
                ? t(state.next.joinable ? "settings.calendar.nextAt" : "settings.calendar.nextNoLink", { when: when(state.next.start) })
                : undefined
            }
          />
          {settings ? (
            <SwitchRow
              label={t("settings.calendar.voice")}
              description={t("settings.calendar.voiceDesc")}
              checked={settings.snapshot?.nyxMeetingVoice === true}
              onChange={(next) => void settings.update("nyxMeetingVoice", next)}
            />
          ) : null}
        </>
      ) : (
        <form className="px-4 py-3" onSubmit={connect}>
          <label htmlFor="zoho-calendar-link" className="text-sm leading-5 font-medium">
            {t("settings.calendar.link")}
          </label>
          <p id="zoho-calendar-help" className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">
            {t("settings.calendar.help")}
          </p>
          <div className="mt-2 flex gap-2">
            <Input
              id="zoho-calendar-link"
              type="password"
              autoComplete="off"
              spellCheck={false}
              aria-describedby="zoho-calendar-help"
              value={link}
              onChange={(event) => setLink(event.target.value)}
            />
            <Button type="submit" size="sm" className="h-9" disabled={busy || !link.trim()}>
              {busy ? t("settings.calendar.connecting") : t("settings.calendar.connect")}
            </Button>
          </div>
        </form>
      )}
      {problem ? (
        <p role="alert" className="px-4 py-3 text-[13px] leading-[18px] text-destructive">
          {problem}
        </p>
      ) : null}
    </Group>
  );
}

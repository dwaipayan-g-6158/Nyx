import { useEffect, useRef, useState } from "react";
import { CalendarClock, Video, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NyxBridge } from "@/lib/bridge";
import { createCalendarApi, type CardMeeting } from "@/lib/bridge/calendar";
import "./meeting.css";

const time = (ms: number) => new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(new Date(ms));

export function heading(start: number, now: number) {
  const minutes = Math.round((start - now) / 60000);
  if (minutes > 0) return "Meeting in " + minutes + " min";
  if (minutes < 0) return "Meeting started " + -minutes + " min ago";
  return "Meeting starting now";
}

export default function MeetingSurface({ bridge }: { bridge: NyxBridge }) {
  const api = useRef(createCalendarApi(bridge)).current;
  const [card, setCard] = useState<CardMeeting[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const off = api.onChanged((state) => setCard(state.card));
    api.state().then(
      (state) => setCard(state?.card ?? []),
      () => setCard([]),
    );
    const clock = setInterval(() => setNow(Date.now()), 5000);
    return () => {
      off();
      clearInterval(clock);
    };
  }, [api]);

  if (!card) return null;
  const close = () => void api.dismiss().catch(() => {});
  const join = async (key: string) => {
    const result = await api.join(key).catch(() => ({ ok: false }));
    setFailed(!result.ok);
  };
  const first = card[0];

  return (
    <section className="flex h-full flex-col p-4" aria-labelledby="meeting-title">
      <header className="flex items-start gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/15 text-[var(--nyx-primary-soft)]">
          <CalendarClock className="size-[18px]" aria-hidden="true" />
        </div>
        <h1 id="meeting-title" className="min-w-0 flex-1 self-center text-sm leading-5 font-semibold">
          {first ? heading(first.start, now) : "No meeting right now"}
        </h1>
        <Button variant="ghost" size="icon-xs" className="-mt-0.5 -mr-1.5" aria-label="Dismiss" onClick={close}>
          <X />
        </Button>
      </header>

      <ul className="meeting-list mt-3 min-h-0 flex-1 overflow-y-auto" tabIndex={0} aria-label="Meetings">
        {card.map((meeting) => (
          <li key={meeting.key} className="flex items-center gap-3 py-1.5">
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-[13px] leading-4 font-medium break-words">{meeting.title}</p>
              <p className="text-xs leading-4 text-muted-foreground">
                {time(meeting.start)}
                {meeting.joinable ? null : " \u00b7 no join link"}
              </p>
            </div>
            {meeting.joinable ? (
              <Button size="sm" aria-label={"Join " + meeting.title} onClick={() => void join(meeting.key)}>
                <Video aria-hidden="true" />
                Join
              </Button>
            ) : null}
          </li>
        ))}
      </ul>

      {failed ? (
        <p role="alert" className="text-xs leading-4 text-destructive">
          Nyx could not open the meeting.
        </p>
      ) : null}
      <div className="flex justify-end gap-2 pt-2">
        {card.some((meeting) => meeting.start > now) ? (
          <Button variant="ghost" size="sm" onClick={() => void api.snooze().catch(() => {})}>
            Remind me at start
          </Button>
        ) : null}
        <Button variant="outline" size="sm" onClick={close}>
          Dismiss
        </Button>
      </div>
    </section>
  );
}

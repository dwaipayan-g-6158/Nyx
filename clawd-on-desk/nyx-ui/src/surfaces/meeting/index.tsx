import { useEffect, useRef, useState } from "react";
import { Video, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NyxBridge } from "@/lib/bridge";
import { createCalendarApi, type CardMeeting } from "@/lib/bridge/calendar";
import { useFitHeight } from "@/lib/useFitHeight";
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
  const fit = useFitHeight(bridge, 360, 360);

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
    <section ref={fit} className="meeting-card" aria-labelledby="meeting-title">
      <header className="flex items-center gap-2 pt-2 pr-2 pl-4">
        <h1 id="meeting-title" className="min-w-0 flex-1 text-xs leading-5 font-medium text-[var(--nyx-primary-soft)] tabular-nums">
          {first ? heading(first.start, now) : "No meeting right now"}
        </h1>
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Dismiss" onClick={close}>
          <X />
        </Button>
      </header>

      <ul className="meeting-list max-h-[240px] overflow-y-auto px-4" tabIndex={0} aria-label="Meetings">
        {card.map((meeting) => (
          <li key={meeting.key} className="flex items-center gap-3 py-2 first:pt-0">
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-base leading-[22px] font-semibold tracking-[-0.01em] break-words">{meeting.title}</p>
              <p className="mt-0.5 text-xs leading-4 text-muted-foreground tabular-nums">
                {time(meeting.start)}
                {meeting.joinable ? null : " · no join link"}
              </p>
            </div>
            {meeting.joinable ? (
              <Button size="sm" className="rounded-full px-3.5" aria-label={"Join " + meeting.title} onClick={() => void join(meeting.key)}>
                <Video aria-hidden="true" />
                Join
              </Button>
            ) : null}
          </li>
        ))}
      </ul>

      {failed ? (
        <p role="alert" className="px-4 text-xs leading-4 text-destructive">
          Nyx could not open the meeting.
        </p>
      ) : null}
      <div className="flex justify-end gap-1 px-2 pt-1 pb-2">
        {card.some((meeting) => meeting.start > now) ? (
          <Button variant="ghost" size="sm" className="mr-auto rounded-full text-muted-foreground" onClick={() => void api.snooze().catch(() => {})}>
            Remind me at start
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" className="rounded-full text-muted-foreground" onClick={close}>
          Dismiss
        </Button>
      </div>
    </section>
  );
}

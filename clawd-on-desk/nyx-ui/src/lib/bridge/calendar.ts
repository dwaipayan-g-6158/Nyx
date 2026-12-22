// Typed wrappers over the calendar domain (src/nyx-ui-calendar.js): the Zoho Calendar link in Settings
// and the meeting card. A window only ever holds a meeting's key; the host opens its join link.
import type { NyxBridge } from "@/lib/bridge";

export type CardMeeting = { key: string; title: string; start: number; joinable: boolean };

export type CalendarState = {
  connected: boolean;
  /** Where the saved link points and its last four characters; the link itself never reaches a window. */
  host: string | null;
  tail: string | null;
  checkedAt: number | null;
  error: string | null;
  next: { title: string; start: number; joinable: boolean } | null;
  card: CardMeeting[];
};

export function calendarState(value: unknown): CalendarState | null {
  const state = value as CalendarState | null | undefined;
  return state && typeof state.connected === "boolean" && Array.isArray(state.card) ? state : null;
}

export function createCalendarApi(bridge: NyxBridge) {
  const call = <T>(method: string, payload?: unknown) => bridge.invoke("calendar", method, payload) as Promise<T>;
  return {
    state: async () => calendarState(await call("getState")),
    connect: (url: string) => call<{ ok: boolean; error?: string }>("connect", { url }),
    disconnect: () => call<CalendarState>("disconnect"),
    checkNow: () => call<CalendarState>("checkNow"),
    join: (key: string) => call<{ ok: boolean }>("join", { key }),
    snooze: () => call<CalendarState>("snooze"),
    dismiss: () => call<CalendarState>("dismiss"),
    onChanged: (cb: (state: CalendarState) => void) =>
      bridge.on("calendar", "changed", (data) => {
        const state = calendarState(data);
        if (state) cb(state);
      }),
  };
}

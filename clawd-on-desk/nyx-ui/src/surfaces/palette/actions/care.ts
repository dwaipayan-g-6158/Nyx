import type { PaletteAction } from "../types";

// The focus timer (pet care). Both methods are in src/nyx-ui-care.js.
const actions: PaletteAction[] = [
  {
    id: "care.focus25",
    title: "Start focus (25 minutes)",
    section: "Actions",
    keywords: ["focus", "timer", "pomodoro", "concentrate", "break"],
    invoke: { domain: "care", method: "startFocus", payload: { minutes: 25 } },
  },
  {
    id: "care.focus50",
    title: "Start focus (50 minutes)",
    section: "Actions",
    keywords: ["focus", "timer", "pomodoro", "concentrate", "break"],
    invoke: { domain: "care", method: "startFocus", payload: { minutes: 50 } },
  },
  {
    id: "care.focusStop",
    title: "Stop focus",
    section: "Actions",
    keywords: ["focus", "timer", "pomodoro", "end", "cancel"],
    invoke: { domain: "care", method: "stopFocus" },
  },
];

export default actions;

import type { PaletteAction } from "../types";

// Memory and tools team (plan A3). The palette methods are in src/nyx-ui-palette.js.
const actions: PaletteAction[] = [
  {
    id: "voice.start",
    title: "Start voice conversation",
    section: "Actions",
    keywords: ["voice", "talk", "speak", "microphone", "mic", "dictate"],
    invoke: { domain: "chat", method: "startVoice" },
  },
  {
    id: "screen.explain",
    title: "Explain screen selection",
    section: "Actions",
    // Reads the image on the clipboard (Win+Shift+S puts it there).
    keywords: ["screen", "snip", "screenshot", "capture", "ocr", "selection"],
    invoke: { domain: "palette", method: "explainSnip" },
  },
  {
    id: "document.analyse",
    title: "Analyse document",
    section: "Actions",
    keywords: ["document", "file", "pdf", "docx", "summarize", "summarise", "read"],
    invoke: { domain: "palette", method: "analyseDocument" },
  },
  {
    id: "memory.review",
    title: "Review saved memories",
    section: "Actions",
    keywords: ["memory", "memories", "notes", "remembered", "manage"],
    invoke: { domain: "palette", method: "openMemory" },
  },
  {
    id: "memory.remember",
    title: "Remember something",
    section: "Actions",
    keywords: ["memory", "note", "save", "remember"],
    invoke: { domain: "memory", method: "add", payload: { category: "general" } },
    input: { placeholder: "What should Nyx remember?" },
  },
  {
    id: "reminder.create",
    title: "Create reminder",
    section: "Actions",
    keywords: ["reminder", "remind", "task", "todo", "alarm", "timer"],
    invoke: { domain: "palette", method: "createReminder" },
    input: { placeholder: "Remind me to... (try \u201Cin 10 minutes\u201D)" },
  },
  {
    id: "reminders.open",
    title: "Open reminders",
    section: "Actions",
    keywords: ["reminders", "tasks", "todo", "list", "upcoming", "snooze", "repeat"],
    invoke: { domain: "app", method: "openSurface", payload: { id: "reminders" } },
  },
  {
    id: "settings.open",
    title: "Open settings",
    section: "Actions",
    keywords: ["settings", "preferences", "options", "configure"],
    invoke: { domain: "palette", method: "openSettings" },
  },
];

export default actions;

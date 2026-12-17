import { Brain, CircleDot, EyeOff, FileText, Headphones, LayoutDashboard, ListTodo, LogIn, Mic, Minimize2, Monitor, Moon, Power, ScanText, Settings, type LucideIcon } from "lucide-react";
import type { Invoke } from "@/lib/bridge/run";

export type RadialItem = { id: string; label: string; hint: string; icon: LucideIcon; invoke: Invoke };

/** Clockwise from the top. The palette methods are in src/nyx-ui-palette.js. */
export const RADIAL_ITEMS: readonly RadialItem[] = [
  { id: "voice", label: "Voice", hint: "Start a voice conversation", icon: Mic, invoke: { domain: "chat", method: "startVoice" } },
  { id: "screen", label: "Screen", hint: "Explain the screen area you copied", icon: ScanText, invoke: { domain: "palette", method: "explainSnip" } },
  { id: "reminders", label: "Reminders", hint: "Open your reminders and tasks", icon: ListTodo, invoke: { domain: "chat", method: "open", payload: { mode: "workspace" } } },
  { id: "settings", label: "Settings", hint: "Open settings", icon: Settings, invoke: { domain: "palette", method: "openSettings" } },
  { id: "memory", label: "Memory", hint: "Review what Nyx remembers", icon: Brain, invoke: { domain: "palette", method: "openMemory" } },
  { id: "document", label: "Document", hint: "Summarise a document", icon: FileText, invoke: { domain: "palette", method: "analyseDocument" } },
];

// Icons for the tray menu's entries (the host sends ids and labels, no icons).
const MORE_ICONS: Record<string, LucideIcon> = {
  mini: Minimize2,
  dnd: Moon,
  hide: EyeOff,
  display: Monitor,
  login: LogIn,
  dashboard: LayoutDashboard,
  calls: Headphones,
  quit: Power,
};

export const moreIconFor = (id: string): LucideIcon => MORE_ICONS[id] ?? (id.startsWith("display:") ? Monitor : CircleDot);

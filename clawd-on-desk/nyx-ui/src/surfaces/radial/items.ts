import { Brain, CircleDot, EyeOff, FileText, Headphones, LayoutDashboard, ListTodo, LogIn, Mic, Minimize2, Monitor, Moon, Power, ScanText, Settings, Timer, type LucideIcon } from "lucide-react";
import type { Invoke } from "@/lib/bridge/run";

export type RadialItem = { id: string; label: string; hint: string; icon: LucideIcon; invoke: Invoke };

/** Clockwise from the top. The palette methods are in src/nyx-ui-palette.js. */
export const RADIAL_ITEMS: readonly RadialItem[] = [
  { id: "voice", label: "Voice", hint: "Start a voice conversation", icon: Mic, invoke: { domain: "chat", method: "startVoice" } },
  { id: "screen", label: "Screen", hint: "Snip part of your screen and ask about it", icon: ScanText, invoke: { domain: "chat", method: "snipAndOpen" } },
  { id: "reminders", label: "Reminders", hint: "Open your reminders", icon: ListTodo, invoke: { domain: "app", method: "openSurface", payload: { id: "reminders" } } },
  { id: "settings", label: "Settings", hint: "Open settings", icon: Settings, invoke: { domain: "palette", method: "openSettings" } },
  { id: "memory", label: "Memory", hint: "Review what Nyx remembers", icon: Brain, invoke: { domain: "palette", method: "openMemory" } },
  { id: "document", label: "Document", hint: "Summarise a document", icon: FileText, invoke: { domain: "palette", method: "analyseDocument" } },
];

export type DialWedge = { id: "mini" | "dnd" | "hide" | "quit"; /** Shown until the host's own label (language and state) arrives. */ fallback: string; icon: LucideIcon; corner: "tl" | "tr" | "br" | "bl" };

/** The centre dial: the system actions, clockwise from the top left. The host's tray entries carry their labels. */
export const DIAL_WEDGES: readonly DialWedge[] = [
  { id: "mini", fallback: "Mini mode", icon: Minimize2, corner: "tl" },
  { id: "dnd", fallback: "Sleep", icon: Moon, corner: "tr" },
  { id: "hide", fallback: "Hide", icon: EyeOff, corner: "br" },
  { id: "quit", fallback: "Quit", icon: Power, corner: "bl" },
];

// Icons for the tray menu's entries (the host sends ids and labels, no icons).
const MORE_ICONS: Record<string, LucideIcon> = {
  mini: Minimize2,
  dnd: Moon,
  hide: EyeOff,
  display: Monitor,
  focus: Timer,
  login: LogIn,
  dashboard: LayoutDashboard,
  calls: Headphones,
  quit: Power,
};

export const moreIconFor = (id: string): LucideIcon => MORE_ICONS[id] ?? (id.startsWith("display:") ? Monitor : CircleDot);

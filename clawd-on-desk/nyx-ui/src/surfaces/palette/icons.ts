import { Bell, BookOpen, Brain, FileText, ListTodo, Mic, NotebookPen, ScanText, Settings, Zap, type LucideIcon } from "lucide-react";

// Line icons for the known actions; any other team's action gets the bolt.
const ICONS: Record<string, LucideIcon> = {
  "voice.start": Mic,
  "screen.explain": ScanText,
  "document.analyse": FileText,
  "memory.review": BookOpen,
  "memory.remember": Brain,
  "reminder.create": Bell,
  "reminders.open": ListTodo,
  "settings.open": Settings,
  "note.create": NotebookPen,
};

export const iconFor = (id: string): LucideIcon => ICONS[id] ?? Zap;

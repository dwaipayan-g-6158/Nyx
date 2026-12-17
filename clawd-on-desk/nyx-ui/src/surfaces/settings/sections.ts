// The one list of Settings sections. SECTION_DEFS is the full, ordered set of eleven; a
// section appears in the navigation as soon as sections/<file>.tsx exists, so a later
// task adds a section by dropping in its component (default export taking SectionProps)
// and any strings in i18n/en.ts. Nothing here needs editing.
import type { ComponentType } from "react";
import {
  BellIcon,
  BrainIcon,
  CpuIcon,
  HeadphonesIcon,
  InfoIcon,
  KeyboardIcon,
  MicIcon,
  PaletteIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  SmileIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import type { StringKey, T } from "@/i18n";
import type { NyxBridge } from "@/lib/bridge";
import type { SettingsState } from "@/lib/settings";

export const SECTION_IDS = [
  "appearance",
  "general",
  "personality",
  "voice",
  "memory",
  "ai-engine",
  "privacy",
  "call-briefs",
  "shortcuts",
  "reminders",
  "advanced",
  "about",
] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export type SectionProps = { bridge: NyxBridge; settings: SettingsState; t: T };
export type SectionModule = { default: ComponentType<SectionProps> };

type SectionDef = { id: SectionId; labelKey: StringKey; icon: LucideIcon; file: string };

const SECTION_DEFS: readonly SectionDef[] = [
  { id: "appearance", labelKey: "settings.nav.appearance", icon: PaletteIcon, file: "Appearance" },
  { id: "general", labelKey: "settings.nav.general", icon: SlidersHorizontalIcon, file: "General" },
  { id: "personality", labelKey: "settings.nav.personality", icon: SmileIcon, file: "Personality" },
  { id: "voice", labelKey: "settings.nav.voice", icon: MicIcon, file: "Voice" },
  { id: "memory", labelKey: "settings.nav.memory", icon: BrainIcon, file: "Memory" },
  { id: "ai-engine", labelKey: "settings.nav.aiEngine", icon: CpuIcon, file: "AiEngine" },
  { id: "privacy", labelKey: "settings.nav.privacy", icon: ShieldCheckIcon, file: "Privacy" },
  { id: "call-briefs", labelKey: "settings.nav.callBriefs", icon: HeadphonesIcon, file: "CallBriefs" },
  { id: "shortcuts", labelKey: "settings.nav.shortcuts", icon: KeyboardIcon, file: "Shortcuts" },
  { id: "reminders", labelKey: "settings.nav.reminders", icon: BellIcon, file: "Reminders" },
  { id: "advanced", labelKey: "settings.nav.advanced", icon: WrenchIcon, file: "Advanced" },
  { id: "about", labelKey: "settings.nav.about", icon: InfoIcon, file: "About" },
];

const modules: Record<string, (() => Promise<SectionModule>) | undefined> = import.meta.glob<SectionModule>([
  "./sections/*.tsx",
  "!./sections/*.test.tsx",
]);

export type Section = SectionDef & { load: () => Promise<SectionModule> };

export const SECTIONS: readonly Section[] = SECTION_DEFS.flatMap((def) => {
  const load = modules["./sections/" + def.file + ".tsx"];
  return load ? [{ ...def, load }] : [];
});

export function isSectionId(value: string | null): value is SectionId {
  return value !== null && (SECTION_IDS as readonly string[]).includes(value);
}

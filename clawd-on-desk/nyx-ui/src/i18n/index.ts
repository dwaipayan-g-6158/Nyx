import { createContext, createElement, useContext, useMemo, type ReactNode } from "react";
import { en, type StringKey } from "./en";

export type { StringKey } from "./en";
export type Lang = "en" | "ko" | "ja";
export type T = (key: StringKey, params?: Record<string, string | number>) => string;

// Mirrors src/locale-resolver.js: the stored choice wins; "system" maps the OS
// locale; everything unsupported (zh included) is English.
export function resolveLang(stored: string | undefined, osLocale: string): Lang {
  if (stored === "en" || stored === "ko" || stored === "ja") return stored;
  if (stored !== "system") return "en";
  const l = (osLocale || "").toLowerCase().replace(/_/g, "-");
  if (l.startsWith("ko")) return "ko";
  if (l.startsWith("ja")) return "ja";
  return "en";
}

// ko and ja fall back to English for every key until they are translated.
const TABLES: Record<Lang, Partial<Record<StringKey, string>>> = { en, ko: {}, ja: {} };

export function createT(lang: Lang): T {
  const table = TABLES[lang] ?? en;
  return (key, params) => {
    const text = table[key] ?? en[key];
    if (text === undefined) return key;
    return params ? text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match)) : text;
  };
}

// English by default, so a component mounted outside a provider (the engine
// popover inside the chat window) still has text.
const LangContext = createContext<T>(createT("en"));

export function LangProvider({ lang, children }: { lang: Lang; children?: ReactNode }) {
  const t = useMemo(() => createT(lang), [lang]);
  return createElement(LangContext.Provider, { value: t }, children);
}

export function useT(): T {
  return useContext(LangContext);
}
